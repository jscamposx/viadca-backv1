/**
 * Formateo de textos y números de la plantilla de Excel.
 *
 * Estaban como métodos privados de `PaqueteExcelTemplate`, una clase de 1.767
 * líneas que para instanciarse monta un workbook de ExcelJS entero. Eso hacía
 * que formatear un precio no se pudiera comprobar sin generar una hoja de
 * cálculo. Son funciones puras: aquí sí se pueden probar.
 */

/** Lo que se necesita de un paquete para desglosar su precio. */
export interface PreciosDelPaquete {
  precio_total?: number | null;
  precio_vuelo?: number | null;
  precio_hospedaje?: number | null;
  descuento?: number | null;
  anticipo?: number | null;
}

/**
 * Locale de los números.
 *
 * `es-ES` agrupa con punto (1.234.567) y `es-MX` con coma (1,234,567). La
 * plantilla usa `es-ES` en todas partes, para una agencia mexicana que factura
 * en MXN. Se conserva porque cambiarlo altera todos los Excel ya emitidos y es
 * una decisión de producto, pero queda aquí señalado y en un solo sitio: el día
 * que se decida, se cambia una constante.
 */
export const LOCALE_NUMEROS = 'es-ES';

const ESTADOS: Readonly<Record<string, string>> = {
  activo: 'ACTIVO',
  inactivo: 'INACTIVO',
  borrador: 'BORRADOR',
  pendiente: 'PENDIENTE',
};

export function etiquetaDeEstado(estado: string): string {
  return ESTADOS[estado.toLowerCase()] || estado.toUpperCase();
}

export function calificacionEnEstrellas(estrellas: number): string {
  if (!estrellas || estrellas === 0) {
    return 'Sin calificación';
  }

  return `${estrellas}/5 estrellas`;
}

/**
 * Agrupa un número con separadores de millar.
 *
 * Ojo con dos cosas que vienen del original y se conservan: un `0` devuelve
 * `'0'` por el guardia de falsy, y una cadena no numérica acaba en `'NaN'`
 * porque `parseInt` no valida. Lo segundo sale en el Excel tal cual.
 */
export function agruparNumero(valor: number | string): string {
  if (!valor) {
    return '0';
  }

  const numero = typeof valor === 'string' ? parseInt(valor, 10) : valor;

  return numero.toLocaleString(LOCALE_NUMEROS);
}

export function formatearPrecio(
  precio: number | null | undefined,
  moneda = 'MXN',
): string {
  if (!precio || precio <= 0) {
    return 'No especificado';
  }

  const simbolo = moneda === 'USD' ? 'USD $' : '$';

  return `${simbolo}${precio.toLocaleString(LOCALE_NUMEROS)} ${moneda}`;
}

/**
 * Desglose de precios en una línea.
 *
 * **Incoherencia conservada:** esto pone siempre `$`, aunque el paquete esté en
 * USD, mientras que `formatearPrecio` sí distingue y escribe `USD $`. Así que
 * un paquete en dólares muestra el total como `USD $1.200 USD` en un sitio y
 * `Total: $1.200` en otro. Es un fallo real, pero cambiarlo altera la salida
 * de los Excel, así que se deja señalado en vez de corregido por mi cuenta.
 */
export function desglosarPrecios(paquete: PreciosDelPaquete): string {
  const partes: string[] = [];
  const agregar = (etiqueta: string, valor: number | null | undefined) => {
    if (valor && valor > 0) {
      partes.push(`${etiqueta}: $${valor.toLocaleString(LOCALE_NUMEROS)}`);
    }
  };

  // El total se añade aparte: el original no le exige `> 0`, solo que sea
  // truthy, y un total negativo saldría igualmente.
  if (paquete.precio_total) {
    partes.push(
      `Total: $${paquete.precio_total.toLocaleString(LOCALE_NUMEROS)}`,
    );
  }

  agregar('Vuelo', paquete.precio_vuelo);
  agregar('Hospedaje', paquete.precio_hospedaje);
  agregar('Descuento', paquete.descuento);
  agregar('Anticipo', paquete.anticipo);

  return partes.join(', ');
}

/** Valor por defecto, que es el que estaba escrito a mano en la plantilla. */
export const URL_PUBLICA_POR_DEFECTO = 'https://www.viadca.app';

/**
 * URL pública de un paquete.
 *
 * El dominio estaba escrito a mano dentro de la plantilla, teniendo
 * `FRONTEND_URL` validada en la configuración desde la Fase 0. Ahora entra como
 * parámetro; el valor por defecto es el que había, así que nada cambia hasta
 * que se le pase la configuración.
 */
export function urlPublicaDelPaquete(
  codigoUrl: string,
  urlBase: string = URL_PUBLICA_POR_DEFECTO,
): string {
  return `${urlBase.replace(/\/+$/, '')}/paquetes/${codigoUrl}`;
}

/**
 * Altura de fila según cuánto texto lleva.
 *
 * Los números son los del original: 22 px de base, 80 caracteres por línea en
 * textos largos y 50 en cortos, con tope de 300 y 150.
 */
export function alturaDeFila(texto: string, textoLargo = false): number {
  if (!texto) {
    return 22;
  }

  const caracteresPorLinea = textoLargo ? 80 : 50;
  const lineas = Math.ceil(texto.length / caracteresPorLinea);

  return Math.max(22, Math.min(lineas * 18, textoLargo ? 300 : 150));
}

/**
 * Aclara un color hexadecimal.
 *
 * Espera seis dígitos SIN almohadilla: `parseInt('#FFF...', 16)` da `NaN` y la
 * salida sería basura. El original tenía la misma limitación; aquí al menos
 * está dicha.
 */
export function aclararColor(color: string, porcentaje: number): string {
  const num = parseInt(color, 16);
  const incremento = Math.round(2.55 * porcentaje);

  const limitar = (canal: number) => Math.max(0, Math.min(255, canal));

  const r = limitar((num >> 16) + incremento);
  const g = limitar(((num >> 8) & 0x00ff) + incremento);
  const b = limitar((num & 0x0000ff) + incremento);

  return (0x1000000 + r * 0x10000 + g * 0x100 + b).toString(16).slice(1);
}
