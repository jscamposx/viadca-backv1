/**
 * Generación de la clave de un mayorista.
 *
 * Esto es lógica de negocio pura y estaba enredada con consultas: el método
 * original intercalaba `findOne` dentro del bucle que construye las variantes,
 * así que no se podía probar sin base de datos y hacía **hasta 31 consultas en
 * serie** para dar de alta un mayorista.
 *
 * Aquí solo se producen las candidatas, en orden de preferencia. Quién está
 * libre lo decide el repositorio, de una sola vez.
 */

/** Letras, acentos incluidos; lo demás no entra en la clave. */
const SOLO_LETRAS = /[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g;

/** Límite de la columna `clave`. */
export const LARGO_MAXIMO_CLAVE = 255;

/**
 * Dos letras de `palabra` a partir de `inicio`.
 *
 * `XX` cuando no quedan letras: es lo que hace que un mayorista sin segundo
 * nombre produzca claves con `XX` en medio, y se conserva tal cual porque hay
 * claves así ya emitidas en producción.
 */
function dosLetras(palabra: string, inicio: number): string {
  const letras = (palabra || '').replace(SOLO_LETRAS, '');
  const base = letras || 'XX';
  const desde = Math.max(0, Math.min(inicio, Math.max(0, base.length - 2)));

  return base.substring(desde, desde + 2).toUpperCase();
}

/**
 * Las claves candidatas, de la más preferida a la menos.
 *
 * El orden es el mismo que tenía el bucle original, para que un alta nueva
 * genere la misma clave que habría generado antes.
 *
 * Ojo con un caso que el código anterior tapaba: si el nombre es de una sola
 * palabra, `dosLetras('', j)` devuelve `XX` para todo `j`, así que el bucle
 * intermedio no aporta nada y las 27 candidatas se quedan en un tercio. Con
 * palabras cortas colapsan todavía más, porque el desplazamiento se recorta
 * ("Sol" da `SO` para i=0 y `OL` para i=1 e i=2, así que 27 se vuelven 6).
 * Por eso existen las cuatro extra, y no son redundantes.
 */
export function clavesCandidatas(
  nombre: string,
  tipoProducto: string,
  ahora: Date = new Date(),
): string[] {
  const anio = ahora.getFullYear();
  const palabras = (nombre || '').trim().split(/\s+/).filter(Boolean);
  const primera = palabras[0] || '';
  const segunda = palabras[1] || '';

  const candidatas: string[] = [];

  for (let i = 0; i <= 2; i++) {
    for (let j = 0; j <= 2; j++) {
      for (let k = 0; k <= 2; k++) {
        candidatas.push(
          `${dosLetras(primera, i)}${dosLetras(segunda, j)}` +
            `${dosLetras(tipoProducto, k)}${anio}`,
        );
      }
    }
  }

  if (!segunda) {
    for (let i = 0; i <= 3; i++) {
      candidatas.push(
        `${dosLetras(primera, i)}${dosLetras(tipoProducto, i)}${anio}`,
      );
    }
  }

  return candidatas.map((clave) => clave.slice(0, LARGO_MAXIMO_CLAVE));
}

/**
 * Variantes de último recurso, cuando todas las candidatas están ocupadas:
 * la base con el día, luego con la hora, y por último con un timestamp.
 */
export function clavesDeRespaldo(
  base: string,
  ahora: Date = new Date(),
): string[] {
  const mes = String(ahora.getMonth() + 1).padStart(2, '0');
  const dia = String(ahora.getDate()).padStart(2, '0');
  const hora = String(ahora.getHours()).padStart(2, '0');
  const minuto = String(ahora.getMinutes()).padStart(2, '0');

  return [
    `${base}${mes}${dia}`,
    `${base}${mes}${dia}${hora}${minuto}`,
    `${base}${ahora.getTime()}`,
  ].map((clave) => clave.slice(0, LARGO_MAXIMO_CLAVE));
}
