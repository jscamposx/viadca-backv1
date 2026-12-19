import { Injectable } from '@nestjs/common';
import { CachePort } from '@shared/ports/cache.port';
import {
  CONTACTO_VACIO,
  ContactoRepositoryPort,
  DatosContacto,
} from '../domain/datos-contacto';
import { ContactoDto } from '../presentation/dto/contacto.dto';

/** Cinco minutos, en milisegundos, que es la unidad de `cache-manager` v7. */
const TTL_MS = 5 * 60 * 1000;
const CLAVE_CACHE = 'contacto';

/**
 * Casos de uso de los datos de contacto.
 *
 * Se mantienen en una sola clase y no en cuatro, una por caso de uso, porque a
 * este tamaño serían cuatro archivos de seis líneas con el mismo constructor:
 * ceremonia, no estructura. La separación que sí aporta aquí es la de las
 * **capas**, no la de los casos de uso.
 *
 * No conoce TypeORM ni `cache-manager`: habla con dos puertos.
 */
@Injectable()
export class ContactoService {
  constructor(
    private readonly repositorio: ContactoRepositoryPort,
    private readonly cache: CachePort,
  ) {}

  async get(): Promise<DatosContacto> {
    const enCache = await this.cache.obtener<DatosContacto>(CLAVE_CACHE);

    if (enCache) {
      return enCache;
    }

    const datos = (await this.repositorio.obtener()) ?? CONTACTO_VACIO;
    await this.cache.guardar(CLAVE_CACHE, datos, TTL_MS);

    return datos;
  }

  /**
   * Reemplaza todos los campos: lo que no venga en el DTO queda a `null`.
   * Es el comportamiento que ya tenía el `POST`.
   */
  async set(dto: ContactoDto): Promise<DatosContacto> {
    return this.guardarYInvalidar(this.desdeDto(dto, CONTACTO_VACIO));
  }

  /**
   * Fusiona con lo que hay: lo que no venga en el DTO se conserva.
   * Es el comportamiento que ya tenía el `PATCH`.
   */
  async update(dto: ContactoDto): Promise<DatosContacto> {
    const actuales = (await this.repositorio.obtener()) ?? CONTACTO_VACIO;
    return this.guardarYInvalidar(this.desdeDto(dto, actuales));
  }

  async clear(): Promise<void> {
    await this.guardarYInvalidar({ ...CONTACTO_VACIO });
  }

  private async guardarYInvalidar(
    datos: DatosContacto,
  ): Promise<DatosContacto> {
    const guardados = await this.repositorio.guardar(datos);

    // Se invalida DESPUÉS de guardar: al revés, una lectura concurrente podría
    // repoblar la caché con los datos viejos entre el borrado y el guardado.
    await this.cache.eliminar(CLAVE_CACHE);

    return guardados;
  }

  /**
   * `base` decide qué pasa con un campo ausente: `CONTACTO_VACIO` lo pone a
   * null (POST) y los datos actuales lo conservan (PATCH). Así la diferencia
   * entre reemplazar y fusionar es un argumento, en vez de dos listas de nueve
   * campos copiadas.
   */
  private desdeDto(dto: ContactoDto, base: DatosContacto): DatosContacto {
    return {
      telefono: dto.telefono ?? base.telefono ?? null,
      email: dto.email ?? base.email ?? null,
      whatsapp: dto.whatsapp ?? base.whatsapp ?? null,
      direccion: dto.direccion ?? base.direccion ?? null,
      horario: dto.horario ?? base.horario ?? null,
      facebook: dto.facebook ?? base.facebook ?? null,
      instagram: dto.instagram ?? base.instagram ?? null,
      tiktok: dto.tiktok ?? base.tiktok ?? null,
      youtube: dto.youtube ?? base.youtube ?? null,
    };
  }
}
