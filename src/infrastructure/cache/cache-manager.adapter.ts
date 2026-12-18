import { Inject, Injectable } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { CachePort } from '../../shared/ports/cache.port';

/**
 * Adaptador de `CachePort` sobre `@nestjs/cache-manager`.
 *
 * Concentra en un punto el detalle de que el TTL va en milisegundos y de que
 * `get` devuelve `null` cuando la clave no existe, mientras que el puerto
 * promete `undefined`. Son diferencias pequeñas, y precisamente por eso
 * conviene que estén aquí y no repetidas en cada servicio.
 */
@Injectable()
export class CacheManagerAdapter extends CachePort {
  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {
    super();
  }

  async obtener<T>(clave: string): Promise<T | undefined> {
    const valor = await this.cache.get<T>(clave);
    return valor ?? undefined;
  }

  async guardar<T>(clave: string, valor: T, ttlMs?: number): Promise<void> {
    await this.cache.set(clave, valor, ttlMs);
  }

  async eliminar(clave: string): Promise<void> {
    await this.cache.del(clave);
  }
}
