/**
 * Qué campos opcionales se aplican en una actualización.
 *
 * Es **otra** semántica que la de `conValoresPorDefecto`, y por eso no se puede
 * reutilizar aquélla: allí la pregunta es «¿el valor es `undefined`?» y aquí es
 * «¿venía la clave en el cuerpo de la petición?». La diferencia importa en un
 * PATCH, porque enviar `{"notas": null}` significa «bórralo» mientras que no
 * enviar `notas` significa «déjalo como está».
 *
 * Eran unas 28 líneas de `if ('x' in dto) detalles.x = dto.x;` seguidas dentro
 * de `update`.
 */

/**
 * Campos que se copian tal cual, conservando un `null` explícito.
 *
 * Si el cliente manda `null`, se guarda `null`.
 */
const COPIA_DIRECTA = [
  'incluye',
  'no_incluye',
  'requisitos',
  'anticipo',
  'notas',
] as const;

/**
 * Campos que convierten cualquier valor falsy a `null` con `?? null`.
 *
 * **La asimetría con `COPIA_DIRECTA` viene del original y se conserva.** No
 * encuentro una razón de negocio para que `anticipo` se copie tal cual y
 * `precio_vuelo` pase por `?? null`: con los dos siendo importes opcionales, lo
 * esperable sería el mismo trato. Pero `?? null` solo cambia el resultado
 * cuando el valor es `undefined`, y `'x' in dto` ya implica que la clave está,
 * así que en la práctica solo difieren si el cliente manda explícitamente
 * `{"precio_vuelo": undefined}`, que en JSON no se puede expresar.
 *
 * O sea: la asimetría es inocua hoy. Se deja igual porque demostrar eso para
 * cada campo cuesta más que conservarla, y queda escrito para quien la vea.
 */
const COPIA_NULIFICANDO = [
  'precio_vuelo',
  'precio_hospedaje',
  'personas',
] as const;

export interface CamposDeActualizacion {
  /** El cuerpo tal como llegó, para poder preguntar qué claves trae. */
  cuerpo: Record<string, unknown>;
  /** Los campos ya desestructurados, que es lo que se fusiona con la entidad. */
  detalles: Record<string, unknown>;
}

/**
 * Aplica sobre `detalles` los campos opcionales presentes en `cuerpo`.
 *
 * Devuelve un objeto nuevo; el original mutaba `paqueteDetails`.
 */
export function aplicarCamposActualizables({
  cuerpo,
  detalles,
}: CamposDeActualizacion): Record<string, unknown> {
  const resultado: Record<string, unknown> = { ...detalles };

  // `descuento` no sigue ninguna de las dos reglas: la columna no admite nulo,
  // así que tanto `null` como ausente acaban en 0. Igual que en `create`.
  if (resultado.descuento === null || resultado.descuento === undefined) {
    resultado.descuento = 0;
  }

  for (const campo of COPIA_DIRECTA) {
    if (campo in cuerpo) {
      resultado[campo] = cuerpo[campo];
    }
  }

  for (const campo of COPIA_NULIFICANDO) {
    if (campo in cuerpo) {
      resultado[campo] = cuerpo[campo] ?? null;
    }
  }

  // `moneda` solo se aplica si además es truthy: un `null` o una cadena vacía
  // dejan la moneda que ya tuviera el paquete, no la borran.
  if ('moneda' in cuerpo && cuerpo.moneda) {
    resultado.moneda = cuerpo.moneda;
  }

  return resultado;
}
