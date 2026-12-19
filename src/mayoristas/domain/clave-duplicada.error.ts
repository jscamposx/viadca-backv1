/**
 * La clave ya estaba en uso al guardar.
 *
 * Existe porque el código anterior hacía `catch (e)` y reintentaba ante
 * cualquier excepción: una caída de conexión, un error de validación o un
 * `NOT NULL` violado se trataban como si fueran un choque de claves, y el
 * reintento solo servía para fallar dos veces en vez de una, perdiendo el error
 * real por el camino.
 *
 * El repositorio es quien sabe traducir el código del driver (1062 en MySQL) a
 * esto; el caso de uso solo reintenta cuando ve este error y deja pasar los
 * demás.
 */
export class ClaveDuplicadaError extends Error {
  constructor(readonly clave: string) {
    super(`La clave "${clave}" ya está en uso`);
    this.name = 'ClaveDuplicadaError';
  }
}
