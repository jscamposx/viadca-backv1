import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StoragePort } from '@shared/ports/storage.port';
import { Imagen } from '../../entities/imagen.entity';
import { CreateImagenDto } from '../dto/create-imagen.dto';
import { UpdateImagenDto } from '../dto/update-imagen.dto';
import { descargarImagenRemota } from '../../common/security/safe-image-fetcher';
import {
  camposCloudinariaParaNueva,
  resolverCampoCloudinary,
} from '../domain/campos-cloudinary';

/**
 * Todo lo que `PaquetesService` hacía con imágenes: unas 245 líneas repartidas
 * en cinco métodos (`prepareImagesForSave`, `processImageWithCloudinary`,
 * `processImagenesWithCloudinary`, `createImage` y `removeImage`).
 *
 * Que estuvieran ahí obligaba al servicio de paquetes a inyectar
 * `Repository<Imagen>` y `StoragePort` para algo que no es su asunto, y hacía
 * que los dos métodos de lote repitieran la misma mecánica de tandas.
 */
@Injectable()
export class ImagenesPaqueteService {
  private readonly logger = new Logger(ImagenesPaqueteService.name);

  /**
   * Las imágenes se suben en tandas de 3 con una pausa de 100 ms entre ellas,
   * para no saturar Cloudinary. Estaba escrito dos veces, con los mismos
   * números; ahora es un sitio.
   */
  private static readonly TAMANO_TANDA = 3;
  private static readonly PAUSA_ENTRE_TANDAS_MS = 100;

  constructor(
    @InjectRepository(Imagen)
    private readonly imagenRepository: Repository<Imagen>,
    private readonly storage: StoragePort,
  ) {}

  /**
   * Aplica `tarea` a cada elemento, en tandas.
   *
   * Es la mecánica que estaba duplicada en `prepareImagesForSave` y en
   * `processImagenesWithCloudinary`.
   */
  private async enTandas<E, R>(
    elementos: E[],
    tarea: (elemento: E) => Promise<R>,
  ): Promise<R[]> {
    const resultados: R[] = [];
    const { TAMANO_TANDA, PAUSA_ENTRE_TANDAS_MS } = ImagenesPaqueteService;

    for (let i = 0; i < elementos.length; i += TAMANO_TANDA) {
      const tanda = elementos.slice(i, i + TAMANO_TANDA);
      resultados.push(...(await Promise.all(tanda.map(tarea))));

      if (i + TAMANO_TANDA < elementos.length) {
        await new Promise((listo) => setTimeout(listo, PAUSA_ENTRE_TANDAS_MS));
      }
    }

    return resultados;
  }

  /**
   * Borra una imagen de Cloudinary si procede.
   *
   * Un fallo aquí se registra pero no se propaga: dejar un archivo huérfano en
   * Cloudinary es preferible a abortar el guardado del paquete. Es el
   * comportamiento que ya había, en los tres sitios donde estaba copiado.
   */
  private async borrarDeCloudinary(imagen: Imagen): Promise<void> {
    if (imagen.tipo !== 'cloudinary' || !imagen.cloudinary_public_id) {
      return;
    }

    try {
      await this.storage.eliminar(imagen.cloudinary_public_id);
      this.logger.log(
        `Imagen eliminada de Cloudinary: ${imagen.cloudinary_public_id}`,
      );
    } catch (error) {
      this.logger.error(
        'Error al eliminar imagen de Cloudinary:',
        (error as Error)?.stack,
      );
    }
  }

  /** Si hay que bajar la imagen de Google Places y subirla a Cloudinary. */
  private requiereDescarga(dto: {
    tipo?: string;
    contenido?: string;
  }): boolean {
    return (
      dto.tipo === 'google_places_url' &&
      Boolean(dto.contenido) &&
      dto.contenido!.startsWith('http')
    );
  }

  async procesarUna(
    imageDto: CreateImagenDto,
    folder = 'paquetes',
  ): Promise<Imagen> {
    try {
      if (imageDto.tipo === 'google_places_url') {
        // La descarga pasa por validación anti-SSRF: HTTPS, lista blanca de
        // dominios, bloqueo de direcciones internas, timeout y tope de tamaño.
        const { buffer, contentType } = await descargarImagenRemota(
          imageDto.contenido,
        );
        const mime = contentType || imageDto.mime_type || 'image/jpeg';
        const nombre = imageDto.nombre || 'google-places.jpg';

        const subida = await this.storage.subir(
          {
            contenido: buffer,
            nombreOriginal: nombre,
            mimeType: mime,
            tamanoBytes: buffer.length,
          },
          folder,
        );

        return Object.assign(new Imagen(), {
          ...imageDto,
          tipo: 'cloudinary',
          contenido: subida.url,
          cloudinary_public_id: subida.publicId,
          cloudinary_url: subida.url,
          mime_type: mime,
          nombre,
        });
      }

      if (imageDto.tipo === 'url') {
        return Object.assign(new Imagen(), {
          ...imageDto,
          cloudinary_public_id: null,
          cloudinary_url: null,
        });
      }

      // 'cloudinary' ya viene con sus datos; cualquier otro tipo pasa tal cual.
      return Object.assign(new Imagen(), imageDto);
    } catch (error) {
      this.logger.error('Error al procesar imagen:', (error as Error)?.stack);
      throw new Error(`Error al procesar imagen: ${(error as Error).message}`);
    }
  }

  async procesarVarias(
    imagenesDto: CreateImagenDto[],
    folder = 'paquetes',
  ): Promise<Imagen[]> {
    if (!imagenesDto || imagenesDto.length === 0) {
      return [];
    }

    return this.enTandas(imagenesDto, (dto) => this.procesarUna(dto, folder));
  }

  /**
   * Reconcilia las imágenes de un paquete con lo que trae el DTO: borra las que
   * ya no están, actualiza las que siguen y crea las nuevas.
   */
  async prepararParaGuardar(
    imagenesActuales: Imagen[],
    imagenesDto: UpdateImagenDto[],
    folder = 'paquetes',
  ): Promise<Imagen[]> {
    const idsEnDto = new Set(imagenesDto.map((dto) => dto.id).filter(Boolean));

    const aEliminar = (imagenesActuales || []).filter(
      (img) => !idsEnDto.has(img.id),
    );

    if (aEliminar.length > 0) {
      for (const imagen of aEliminar) {
        await this.borrarDeCloudinary(imagen);
      }
      await this.imagenRepository.remove(aEliminar);
    }

    return this.enTandas(imagenesDto, async (dto) => {
      const existente = dto.id
        ? (imagenesActuales || []).find((img) => img.id === dto.id)
        : undefined;

      if (!existente) {
        return this.crearDesdeDto(dto, folder);
      }

      if (this.requiereDescarga(dto)) {
        const procesada = await this.procesarUna(
          dto as CreateImagenDto,
          folder,
        );
        return Object.assign(existente, procesada);
      }

      return Object.assign(existente, {
        tipo: dto.tipo,
        contenido: dto.contenido,
        orden: dto.orden,
        nombre: dto.nombre,
        mime_type: dto.mime_type,
        // Estas dos reglas parecen reducibles y no lo son: ver
        // `domain/campos-cloudinary`, donde está demostrado con las 80
        // combinaciones de entrada.
        cloudinary_public_id: resolverCampoCloudinary(
          dto.tipo,
          dto.cloudinary_public_id,
          existente.cloudinary_public_id,
        ),
        cloudinary_url: resolverCampoCloudinary(
          dto.tipo,
          dto.cloudinary_url,
          existente.cloudinary_url,
        ),
      });
    });
  }

  private async crearDesdeDto(
    dto: UpdateImagenDto,
    folder: string,
  ): Promise<Imagen> {
    if (this.requiereDescarga(dto)) {
      return this.procesarUna(dto as CreateImagenDto, folder);
    }

    return Object.assign(this.imagenRepository.create(), {
      ...dto,
      ...camposCloudinariaParaNueva(dto),
    });
  }

  async eliminar(imagenId: string): Promise<void> {
    const imagen = await this.imagenRepository.findOne({
      where: { id: imagenId },
    });

    if (!imagen) {
      throw new NotFoundException(`Imagen con ID "${imagenId}" no encontrada.`);
    }

    await this.borrarDeCloudinary(imagen);

    const resultado = await this.imagenRepository.delete(imagenId);

    if (resultado.affected === 0) {
      throw new NotFoundException(
        `Error al eliminar imagen con ID "${imagenId}".`,
      );
    }
  }
}
