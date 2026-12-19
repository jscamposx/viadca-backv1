import {
  Injectable,
  InternalServerErrorException,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import type { Cache } from 'cache-manager';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Paquete } from '../entidades/paquete.entity';
import { CreatePaqueteDto } from '../dto/create-paquete.dto';
import { ImagenesPaqueteService } from './imagenes-paquete.service';
import { PaquetesConsultasService } from './paquetes-consultas.service';
import { EnsamblajePaqueteService } from './ensamblaje-paquete.service';
import { CachePaquetesService } from './cache-paquetes.service';
import { PaquetePartesPort } from '../domain/paquete-partes.port';
import { ReferenciasExternasPort } from '../domain/referencias-externas.port';
import { leerRangoDeFechas } from '../domain/fechas-paquete';
import { conValoresPorDefecto } from '../domain/valores-por-defecto';
import {
  normalizarTipoAcceso,
  notificaAAutorizados,
} from '../domain/tipo-acceso';
import { PaquetesNotificacionService } from '../paquetes-notificacion.service';

/**
 * Un caso de uso, un archivo.
 *
 * `create` y `update` no encogen más por extracción: lo que queda dentro es
 * coordinación real —la transacción, el orden en que se guardan las partes del
 * agregado, la invalidación de caché—, y eso es largo por naturaleza. Lo que sí
 * se puede es darle a cada uno su archivo, que es lo que el criterio de 250–300
 * líneas pedía de verdad.
 */
@Injectable()
export class CrearPaqueteService {
  private readonly logger = new Logger(CrearPaqueteService.name);

  constructor(
    @InjectRepository(Paquete)
    private readonly paqueteRepository: Repository<Paquete>,
    private readonly imagenes: ImagenesPaqueteService,
    private readonly partes: PaquetePartesPort,
    private readonly referencias: ReferenciasExternasPort,
    private readonly consultas: PaquetesConsultasService,
    private readonly ensamblaje: EnsamblajePaqueteService,
    private readonly cachePaquetes: CachePaquetesService,
    private readonly notificacionService: PaquetesNotificacionService,
    private readonly dataSource: DataSource,
  ) {}

  async create(createPaqueteDto: CreatePaqueteDto): Promise<Paquete> {
    this.logger.log(`Creando nuevo paquete: ${createPaqueteDto.titulo}`);

    // Usar transacción para garantizar consistencia
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const {
        mayoristasIds,
        destinos: destinosDto,
        imagenes: imagenesDto,
        hotel: hotelDto,
        itinerario_texto,
        fecha_inicio,
        fecha_fin,
        favorito,
        usuariosAutorizadosIds,
        ...paqueteData
      } = createPaqueteDto;

      const { inicio, fin, duracionDias } = leerRangoDeFechas(
        fecha_inicio,
        fecha_fin,
      );

      const datosConDefectos = conValoresPorDefecto(
        paqueteData as unknown as Record<string, unknown>,
      );

      const paquete = this.paqueteRepository.create(
        datosConDefectos as unknown as Partial<Paquete>,
      );

      paquete.duracion_dias = duracionDias;
      paquete.fecha_inicio = inicio;
      paquete.fecha_fin = fin;

      paquete.codigoUrl = await this.ensamblaje.generarCodigoUrlLibre();

      if (mayoristasIds && mayoristasIds.length > 0) {
        try {
          paquete.mayoristas =
            await this.ensamblaje.findMayoristasByIds(mayoristasIds);
        } catch (error) {
          this.logger.error('Error cargando mayoristas', error);
          throw new BadRequestException('Uno o más mayoristas no existen');
        }
      }

      if (destinosDto && destinosDto.length > 0) {
        try {
          paquete.destinos =
            await this.ensamblaje.processDestinosAsync(destinosDto);
        } catch (error) {
          this.logger.error('Error procesando destinos', error);
          throw new InternalServerErrorException(
            'Error al procesar los destinos del paquete',
          );
        }
      }

      if (imagenesDto && imagenesDto.length > 0) {
        try {
          paquete.imagenes = await this.imagenes.procesarVarias(
            imagenesDto,
            'paquetes',
          );
        } catch (error) {
          this.logger.error('Error subiendo imágenes del paquete', error);
          throw new InternalServerErrorException(
            'Error al subir las imágenes del paquete',
          );
        }
      }

      if (hotelDto !== null && hotelDto !== undefined) {
        try {
          const hotelImagenes = hotelDto.imagenes
            ? await this.imagenes.procesarVarias(hotelDto.imagenes, 'hoteles')
            : [];

          paquete.hotel = this.partes.nuevoHotel({
            ...hotelDto,
            imagenes: hotelImagenes,
          });
        } catch (error) {
          this.logger.error('Error procesando hotel', error);
          throw new InternalServerErrorException(
            'Error al procesar el hotel del paquete',
          );
        }
      } else {
        paquete.hotel = null;
      }

      if (itinerario_texto) {
        try {
          paquete.itinerarios =
            this.ensamblaje.parseItinerario(itinerario_texto);
        } catch (error) {
          this.logger.error('Error parseando itinerario', error);
          throw new BadRequestException('Formato de itinerario inválido');
        }
      }

      if (favorito !== undefined) (paquete as any).favorito = favorito;

      // Manejar usuarios autorizados para paquetes privados
      if (usuariosAutorizadosIds && usuariosAutorizadosIds.length > 0) {
        try {
          paquete.usuariosAutorizados =
            await this.referencias.buscarUsuariosPorIds(usuariosAutorizadosIds);
        } catch (error) {
          this.logger.error('Error cargando usuarios autorizados', error);
          throw new BadRequestException(
            'Error al verificar usuarios autorizados',
          );
        }
      }

      // Guardar el paquete con la transacción
      const paqueteGuardado = await queryRunner.manager.save(paquete);

      // Commit de la transacción
      await queryRunner.commitTransaction();

      this.logger.log(
        `✅ Paquete creado exitosamente: ${paqueteGuardado.codigoUrl}`,
      );

      // A 'link-privado' no se notifica: cualquiera con la URL entra, así que
      // no hay acceso que conceder. La regla vive en domain/tipo-acceso.
      if (
        notificaAAutorizados(
          normalizarTipoAcceso(paqueteGuardado.tipoAcceso),
        ) &&
        paqueteGuardado.usuariosAutorizados?.length > 0
      ) {
        // Enviar notificaciones de forma asíncrona (no bloqueante)
        this.notificacionService
          .notificarAccesoMultiplesUsuarios(
            paqueteGuardado.usuariosAutorizados,
            paqueteGuardado,
          )
          .catch((err) => {
            this.logger.error('Error enviando notificaciones por email', err);
            // No fallar la creación del paquete si falla el email
          });
      }

      await this.cachePaquetes.invalidarCacheListadoPublico();

      return paqueteGuardado;
    } catch (error) {
      // Rollback de la transacción en caso de error
      await queryRunner.rollbackTransaction();

      this.logger.error('Error creando paquete', error);

      // Re-lanzar errores específicos
      if (
        error instanceof BadRequestException ||
        error instanceof InternalServerErrorException
      ) {
        throw error;
      }

      // Error genérico
      throw new InternalServerErrorException(
        'Error al crear el paquete. Por favor, intenta nuevamente.',
      );
    } finally {
      // Liberar el queryRunner
      await queryRunner.release();
    }
  }
}
