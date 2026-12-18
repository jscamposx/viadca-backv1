/**
 * Puerto de caché.
 *
 * El TTL se expresa **en milisegundos**, igual que `cache-manager` v7. Se deja
 * dicho porque la documentación del proyecto afirmaba durante un tiempo que
 * eran segundos, y un TTL mil veces menor de lo previsto no da ningún error:
 * simplemente la caché no sirve de nada.
 */

export abstract class CachePort {
  abstract obtener<T>(clave: string): Promise<T | undefined>;

  abstract guardar<T>(clave: string, valor: T, ttlMs?: number): Promise<void>;

  abstract eliminar(clave: string): Promise<void>;
}
