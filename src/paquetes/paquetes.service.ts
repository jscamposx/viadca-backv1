import { Injectable, Logger, Inject } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Paquete } from './entidades/paquete.entity';
import { CreateImagenDto } from './dto/create-imagen.dto';
import { StoragePort } from '@shared/ports/storage.port';
import { ImagenesPaqueteService } from './application/imagenes-paquete.service';
import { PaquetesConsultasService } from './application/paquetes-consultas.service';
import { EnsamblajePaqueteService } from './application/ensamblaje-paquete.service';
import { CachePaquetesService } from './application/cache-paquetes.service';
import { PaquetePartesPort } from './domain/paquete-partes.port';
import { ReferenciasExternasPort } from './domain/referencias-externas.port';
import { SoftDeleteService } from '../common/services/soft-delete.service';
import { PaquetesNotificacionService } from './paquetes-notificacion.service';

@Injectable()
export class PaquetesService extends SoftDeleteService<Paquete> {
  private readonly logger = new Logger(PaquetesService.name);

  constructor(
    @InjectRepository(Paquete)
    private readonly paqueteRepository: Repository<Paquete>,
    private readonly storage: StoragePort,
    private readonly notificacionService: PaquetesNotificacionService,
    private readonly imagenes: ImagenesPaqueteService,
    // Las partes del agregado (hotel, imágenes, itinerarios, destinos) y las
    // referencias a otros módulos pasan por puertos. Antes eran seis
    // `Repository<T>` inyectados aquí para diez llamadas en total.
    private readonly partes: PaquetePartesPort,
    private readonly referencias: ReferenciasExternasPort,
    // Cargar el agregado es una consulta, y un mandato empieza por una. Esto
    // además evita algo que el compilador cazó al partir el servicio: sin el
    // `findOne` propio, las llamadas caían en el de `SoftDeleteService`, que
    // devuelve null en vez de lanzar 404.
    private readonly consultas: PaquetesConsultasService,
    private readonly ensamblaje: EnsamblajePaqueteService,
    private readonly cachePaquetes: CachePaquetesService,
    private readonly dataSource: DataSource,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {
    super(paqueteRepository);
  }

  /**
   * Clave del listado público cacheado (ver `@CacheKey` en
   * `PaquetesPublicController.findAllPublicSimple`).
   */

  /** Sobrescrito para invalidar la caché del listado público. */
  async softDelete(id: string): Promise<boolean> {
    const resultado = await super.softDelete(id);
    await this.cachePaquetes.invalidarCacheListadoPublico();
    return resultado;
  }

  /** Sobrescrito para invalidar la caché del listado público. */
  async restore(id: string): Promise<boolean> {
    const resultado = await super.restore(id);
    await this.cachePaquetes.invalidarCacheListadoPublico();
    return resultado;
  }

  /**
   * Las imágenes se gestionan en `ImagenesPaqueteService`. Este método se
   * conserva porque el controlador lo llama: delega y ya está.
   *
   * Su pareja `removeImage` se ha eliminado: no la llamaba nadie. El borrado de
   * imágenes se hace hoy por `DELETE /admin/upload/image/:publicId`, en el
   * módulo `media`. **Ojo, esa ruta borra el archivo de Cloudinary pero no la
   * fila de `imagenes`**, así que deja un registro apuntando a un asset que ya
   * no existe. No lo arreglo aquí porque pide decidir antes si la ruta debería
   * recibir el id de la imagen en vez del publicId.
   */
  createImage(paqueteId: string, dto: CreateImagenDto) {
    return this.crearImagenDePaquete(paqueteId, dto);
  }

  private async crearImagenDePaquete(paqueteId: string, dto: CreateImagenDto) {
    const paquete = await this.consultas.findOne(paqueteId);
    const procesada = await this.imagenes.procesarUna(dto, 'paquetes');

    return this.partes.guardarImagen(
      this.partes.nuevaImagen({ ...procesada, paquete }),
    );
  }

  /**
   * Eliminación permanente (hard delete) de un paquete
   * Limpia todas las relaciones antes de eliminar para evitar errores de FK
   */
  async hardDelete(id: string): Promise<boolean> {
    try {
      // Cargar el paquete con todas las relaciones
      const paquete = await this.paqueteRepository.findOne({
        where: { id },
        relations: [
          'usuariosAutorizados',
          'mayoristas',
          'imagenes',
          'destinos',
          'itinerarios',
          'hotel',
        ],
        withDeleted: true, // Incluir soft-deleted
      });

      if (!paquete) {
        return false;
      }

      // 1. Limpiar relación ManyToMany con usuarios autorizados
      if (
        paquete.usuariosAutorizados &&
        paquete.usuariosAutorizados.length > 0
      ) {
        paquete.usuariosAutorizados = [];
        await this.paqueteRepository.save(paquete);
      }

      // 2. Limpiar relación ManyToMany con mayoristas
      if (paquete.mayoristas && paquete.mayoristas.length > 0) {
        paquete.mayoristas = [];
        await this.paqueteRepository.save(paquete);
      }

      // 3. Eliminar imágenes de Cloudinary
      if (paquete.imagenes && paquete.imagenes.length > 0) {
        for (const imagen of paquete.imagenes) {
          if (imagen.tipo === 'cloudinary' && imagen.cloudinary_public_id) {
            try {
              await this.storage.eliminar(imagen.cloudinary_public_id);
              this.logger.log(
                `🗑️ Imagen eliminada de Cloudinary: ${imagen.cloudinary_public_id}`,
              );
            } catch (error) {
              this.logger.error(
                `❌ Error al eliminar imagen de Cloudinary:`,
                error?.stack,
              );
            }
          }
        }
      }

      // 4. Eliminar imágenes del hotel de Cloudinary
      if (paquete.hotel?.imagenes && paquete.hotel.imagenes.length > 0) {
        for (const imagen of paquete.hotel.imagenes) {
          if (imagen.tipo === 'cloudinary' && imagen.cloudinary_public_id) {
            try {
              await this.storage.eliminar(imagen.cloudinary_public_id);
              this.logger.log(
                `🗑️ Imagen de hotel eliminada de Cloudinary: ${imagen.cloudinary_public_id}`,
              );
            } catch (error) {
              this.logger.error(
                `❌ Error al eliminar imagen de hotel:`,
                error?.stack,
              );
            }
          }
        }
      }

      // 5. Eliminar el paquete permanentemente (cascade eliminará destinos, itinerarios, hotel, imagenes)
      await this.paqueteRepository.remove(paquete);

      this.logger.log(`✅ Paquete ${id} eliminado permanentemente`);
      await this.cachePaquetes.invalidarCacheListadoPublico();

      return true;
    } catch (error) {
      this.logger.error(
        `❌ Error en hardDelete del paquete ${id}:`,
        error?.stack,
      );
      throw error;
    }
  }

  /**
   * Verifica si un usuario puede acceder a un paquete específico

  /**
   * Verifica si un usuario tiene acceso a un paquete específico
   * - Públicos: todos pueden verlo (con o sin login)
   * - Privados: solo usuarios logueados autorizados o admin
   * NO requiere verificación de email, solo login
   */
}
