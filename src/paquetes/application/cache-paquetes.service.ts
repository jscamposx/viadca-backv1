import { Inject, Injectable, Logger } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';

/**
 * Invalidación de la caché del listado público.
 *
 * Es un solo método, pero lo llaman los cinco mandatos (`create`, `update`,
 * `softDelete`, `restore`, `hardDelete`). Al repartirlos en archivos distintos,
 * la alternativa era que cada uno inyectara el `CACHE_MANAGER` y repitiera la
 * clave, que es exactamente como se cuelan las invalidaciones incompletas.
 */
@Injectable()
export class CachePaquetesService {
  private readonly logger = new Logger(CachePaquetesService.name);

  private static readonly CACHE_KEY_LISTADO_PUBLICO = 'paquetes:publico:simple';

  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  /**
   * Invalida el listado público tras una mutación.
   *
   * Hasta ahora no existía invalidación ninguna, pero daba igual: el TTL real
   * era de 300 ms. Al corregirlo a 5 minutos (bloque F), sin esto un paquete
   * nuevo tardaría hasta 5 minutos en aparecer en la web.
   */
  async invalidarCacheListadoPublico(): Promise<void> {
    try {
      await this.cache.del(CachePaquetesService.CACHE_KEY_LISTADO_PUBLICO);
    } catch (error) {
      // Un fallo al invalidar no debe tumbar la operación de negocio.
      this.logger.warn(
        `No se pudo invalidar la caché del listado público: ${error instanceof Error ? error.message : error}`,
      );
    }
  }
}
