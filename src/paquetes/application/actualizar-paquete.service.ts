import { Injectable, Logger } from '@nestjs/common';
import type { Cache } from 'cache-manager';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Paquete } from '../entidades/paquete.entity';
import { UpdatePaqueteDto } from '../dto/update-paquete.dto';
import { ImagenesPaqueteService } from './imagenes-paquete.service';
import { PaquetesConsultasService } from './paquetes-consultas.service';
import { EnsamblajePaqueteService } from './ensamblaje-paquete.service';
import { CachePaquetesService } from './cache-paquetes.service';
import { PaquetePartesPort } from '../domain/paquete-partes.port';
import { ReferenciasExternasPort } from '../domain/referencias-externas.port';
import { aplicarCamposActualizables } from '../domain/campos-actualizables';
import { leerRangoDeFechas } from '../domain/fechas-paquete';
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
export class ActualizarPaqueteService {
  private readonly logger = new Logger(ActualizarPaqueteService.name);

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
  ) {}

  async update(
    id: string,
    updatePaqueteDto: UpdatePaqueteDto,
  ): Promise<Paquete> {
    const paquete = await this.consultas.findOne(id);
    const {
      mayoristasIds,
      hotel: hotelData,
      imagenes: imagenesDto,
      destinos: destinosDto,
      itinerario_texto,
      fecha_inicio,
      fecha_fin,
      favorito,
      usuariosAutorizadosIds,
      ...paqueteDetails
    } = updatePaqueteDto;

    // En un PATCH, «no enviar notas» y «enviar notas: null» son cosas
    // distintas, y por eso esto mira las claves presentes y no si el valor es
    // undefined. La regla, y la asimetría que arrastra, están en
    // `domain/campos-actualizables`.
    const detalles = aplicarCamposActualizables({
      cuerpo: updatePaqueteDto as unknown as Record<string, unknown>,
      detalles: paqueteDetails as unknown as Record<string, unknown>,
    });

    this.paqueteRepository.merge(
      paquete,
      detalles as unknown as Partial<Paquete>,
    );

    // Solo si se envían AMBAS. `permitirMismoDia: false` conserva la validación
    // estricta que tenía este endpoint y que `create` no tiene: ver la nota en
    // `domain/fechas-paquete`.
    if (fecha_inicio && fecha_fin) {
      const rango = leerRangoDeFechas(fecha_inicio, fecha_fin, {
        permitirMismoDia: false,
      });

      paquete.duracion_dias = rango.duracionDias;
      paquete.fecha_inicio = rango.inicio;
      paquete.fecha_fin = rango.fin;
    }

    if (mayoristasIds) {
      paquete.mayoristas =
        await this.ensamblaje.findMayoristasByIds(mayoristasIds);
    }
    if ('hotel' in updatePaqueteDto) {
      if (hotelData === null) {
        if (paquete.hotel) {
          await this.partes.eliminarHotel(paquete.hotel);
          paquete.hotel = null;
        }
      } else if (hotelData) {
        paquete.hotel = await this.ensamblaje.prepareHotelForSave(
          paquete.hotel,
          hotelData,
        );
      }
    }
    if (imagenesDto) {
      paquete.imagenes = await this.imagenes.prepararParaGuardar(
        paquete.imagenes,
        imagenesDto,
        'paquetes',
      );
    }
    if (itinerario_texto !== undefined) {
      if (paquete.itinerarios?.length > 0) {
        await this.partes.eliminarItinerarios(paquete.itinerarios);
      }
      paquete.itinerarios = this.ensamblaje.parseItinerario(itinerario_texto);
    }
    if (destinosDto) {
      if (paquete.destinos?.length > 0) {
        await this.partes.eliminarDestinos(paquete.destinos);
      }

      paquete.destinos =
        await this.ensamblaje.processDestinosAsync(destinosDto);
    }

    if (favorito !== undefined) paquete.favorito = favorito;

    // Guardar usuarios autorizados anteriores para detectar nuevos
    const usuariosAnteriores = paquete.usuariosAutorizados || [];

    // Actualizar usuarios autorizados
    if (usuariosAutorizadosIds !== undefined) {
      if (usuariosAutorizadosIds.length > 0) {
        paquete.usuariosAutorizados =
          await this.referencias.buscarUsuariosPorIds(usuariosAutorizadosIds);
      } else {
        paquete.usuariosAutorizados = [];
      }
    }

    // Guardar el paquete
    const paqueteActualizado = await this.paqueteRepository.save(paquete);

    // Solo a los usuarios NUEVOS, y solo si el tipo notifica.
    if (
      notificaAAutorizados(
        normalizarTipoAcceso(paqueteActualizado.tipoAcceso),
      ) &&
      usuariosAutorizadosIds !== undefined
    ) {
      const nuevosUsuarios = this.notificacionService.detectarNuevosUsuarios(
        usuariosAnteriores,
        paqueteActualizado.usuariosAutorizados || [],
      );

      if (nuevosUsuarios.length > 0) {
        // Enviar notificaciones de forma asíncrona (no bloqueante)
        this.notificacionService
          .notificarAccesoMultiplesUsuarios(nuevosUsuarios, paqueteActualizado)
          .catch((err) =>
            this.logger.error(
              'Error enviando notificaciones a nuevos usuarios:',
              err,
            ),
          );
      }
    }

    await this.cachePaquetes.invalidarCacheListadoPublico();

    return paqueteActualizado;
  }
}
