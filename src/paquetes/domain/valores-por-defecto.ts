/**
 * Valores por defecto de un paquete nuevo.
 *
 * Eran unas 45 líneas de `if (x === undefined) x = null;` seguidas dentro de
 * `create`, una por campo, más el caso aparte de `descuento` y el de `moneda`.
 *
 * Reunirlas tiene un motivo concreto además del tamaño: así se ve de una pasada
 * **cuáles** son los campos opcionales, que es justo lo que el bloque original
 * escondía. Añadir uno nuevo era copiar otro `if` y confiar en no olvidarse.
 */

/** Campos que, si no vienen, se guardan como `null` explícito. */
const CAMPOS_OPCIONALES = [
  'incluye',
  'no_incluye',
  'requisitos',
  'anticipo',
  'precio_vuelo',
  'precio_hospedaje',
  'personas',
  'notas',
] as const;

/**
 * Lo que esta función garantiza que existe en la salida.
 *
 * El genérico por sí solo devolvía `T`, así que los campos que la función
 * *añade* no se veían en el tipo: `conValoresPorDefecto({}).descuento` no
 * compilaba, aunque en tiempo de ejecución sí estaba.
 */
export type ValoresRellenados = {
  descuento: number;
  moneda: string;
} & Record<(typeof CAMPOS_OPCIONALES)[number], unknown>;

/**
 * La salida **sustituye** las claves que la función rellena, en vez de
 * intersecarlas: `{ descuento: null } & { descuento: number }` colapsa a
 * `never`, y entonces no se puede leer ningún campo del resultado.
 */
export type ConDefectos<T> = Omit<T, keyof ValoresRellenados> &
  ValoresRellenados;

/**
 * Rellena los valores por defecto sobre una copia.
 *
 * El original mutaba `paqueteData`, que venía de desestructurar el DTO. Aquí se
 * devuelve un objeto nuevo: el comportamiento es el mismo y deja de importar en
 * qué orden se llame.
 *
 * Dos detalles que se conservan del original:
 *
 *  - `descuento` distingue `null` de `undefined` y ambos van a `0`, no a `null`,
 *    porque la columna no admite nulo.
 *  - `moneda` cae a `'MXN'` tanto si falta la clave como si vale `null` o
 *    `undefined`. El original lo comprobaba con `!('moneda' in paqueteData)`
 *    además de los dos valores.
 */
export function conValoresPorDefecto<T extends Record<string, unknown>>(
  datos: T,
): ConDefectos<T> {
  const resultado: Record<string, unknown> = { ...datos };

  if (resultado.descuento === null || resultado.descuento === undefined) {
    resultado.descuento = 0;
  }

  for (const campo of CAMPOS_OPCIONALES) {
    if (resultado[campo] === undefined) {
      resultado[campo] = null;
    }
  }

  if (resultado.moneda === null || resultado.moneda === undefined) {
    resultado.moneda = 'MXN';
  }

  return resultado as ConDefectos<T>;
}
