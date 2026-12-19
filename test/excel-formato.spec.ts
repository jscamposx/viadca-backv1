import {
  aclararColor,
  agruparNumero,
  alturaDeFila,
  calificacionEnEstrellas,
  desglosarPrecios,
  etiquetaDeEstado,
  formatearPrecio,
  URL_PUBLICA_POR_DEFECTO,
  urlPublicaDelPaquete,
} from '../src/excel/templates/formato';

/**
 * Pruebas de caracterización del formateo de la plantilla de Excel.
 *
 * Antes nada de esto se podía comprobar: eran métodos privados de una clase que
 * para instanciarse monta un workbook de ExcelJS, así que verificar un precio
 * pedía generar una hoja de cálculo entera.
 *
 * Varias pruebas fijan comportamientos que considero defectuosos. Están
 * marcadas, y la razón de no corregirlos aquí es que cambian la salida de los
 * Excel que ya se emiten: son decisiones de producto, no de refactor.
 */

describe('etiquetaDeEstado', () => {
  it.each([
    ['activo', 'ACTIVO'],
    ['Activo', 'ACTIVO'],
    ['INACTIVO', 'INACTIVO'],
    ['borrador', 'BORRADOR'],
    ['pendiente', 'PENDIENTE'],
  ])('%s -> %s', (entrada, esperado) => {
    expect(etiquetaDeEstado(entrada)).toBe(esperado);
  });

  it('un estado desconocido se devuelve en mayúsculas', () => {
    expect(etiquetaDeEstado('archivado')).toBe('ARCHIVADO');
  });
});

describe('calificacionEnEstrellas', () => {
  it('sin estrellas dice que no hay calificación', () => {
    expect(calificacionEnEstrellas(0)).toBe('Sin calificación');
  });

  it('con estrellas da la fracción sobre 5', () => {
    expect(calificacionEnEstrellas(4)).toBe('4/5 estrellas');
  });

  it('no valida el máximo: un 9 pasa igual', () => {
    // Comportamiento actual. Un hotel con 9 estrellas saldría como "9/5".
    expect(calificacionEnEstrellas(9)).toBe('9/5 estrellas');
  });
});

describe('agruparNumero', () => {
  it('agrupa con el separador de es-ES, que usa punto', () => {
    expect(agruparNumero(1234567)).toBe('1.234.567');
  });

  it('el cero sale como "0"', () => {
    expect(agruparNumero(0)).toBe('0');
  });

  it('DEFECTO CONSERVADO: una cadena no numérica acaba como "NaN"', () => {
    // parseInt no valida, y esto llega al Excel tal cual.
    expect(agruparNumero('no-es-un-numero')).toBe('NaN');
  });

  it('una cadena numérica sí se agrupa', () => {
    expect(agruparNumero('45000')).toBe('45.000');
  });
});

describe('formatearPrecio', () => {
  it.each([null, undefined, 0, -5])('%p da "No especificado"', (valor) => {
    expect(formatearPrecio(valor)).toBe('No especificado');
  });

  it('MXN por defecto', () => {
    expect(formatearPrecio(12000)).toBe('$12.000 MXN');
  });

  it('USD lleva el prefijo USD', () => {
    expect(formatearPrecio(1200, 'USD')).toBe('USD $1200 USD');
  });

  it('SORPRESA DEL LOCALE: es-ES no agrupa los números de 4 dígitos', () => {
    // No es un fallo del código, es cómo funciona es-ES (ECMA-402 pide un
    // mínimo de dos dígitos para agrupar). Merece quedar escrito porque invita
    // a pensar que el formateo está roto: 1200 sale sin punto y 20000 con él.
    expect(formatearPrecio(1200)).toBe('$1200 MXN');
    expect(formatearPrecio(12000)).toBe('$12.000 MXN');
  });

  it('una moneda desconocida usa el símbolo genérico', () => {
    expect(formatearPrecio(100, 'EUR')).toBe('$100 EUR');
  });
});

describe('desglosarPrecios', () => {
  it('omite los importes ausentes o en cero', () => {
    expect(
      desglosarPrecios({
        precio_total: 20000,
        precio_vuelo: 0,
        precio_hospedaje: null,
        descuento: 1500,
      }),
    ).toBe('Total: $20.000, Descuento: $1500');
  });

  it('mantiene el orden: total, vuelo, hospedaje, descuento, anticipo', () => {
    expect(
      desglosarPrecios({
        precio_total: 1,
        precio_vuelo: 2,
        precio_hospedaje: 3,
        descuento: 4,
        anticipo: 5,
      }),
    ).toBe('Total: $1, Vuelo: $2, Hospedaje: $3, Descuento: $4, Anticipo: $5');
  });

  it('sin ningún importe devuelve cadena vacía', () => {
    expect(desglosarPrecios({})).toBe('');
  });

  it('DEFECTO CONSERVADO: el total no exige ser positivo', () => {
    // A diferencia del resto de partidas, que piden `> 0`, el total solo tiene
    // que ser truthy: un negativo entra.
    expect(desglosarPrecios({ precio_total: -500 })).toBe('Total: $-500');
  });

  it('DEFECTO CONSERVADO: siempre pone $, ignorando la moneda', () => {
    // formatearPrecio sí distingue USD, así que un paquete en dólares aparece
    // como "USD $1.200 USD" en un sitio y "Total: $1.200" en otro.
    expect(desglosarPrecios({ precio_total: 1200 })).toBe('Total: $1200');
  });
});

describe('urlPublicaDelPaquete', () => {
  it('por defecto usa el dominio que estaba escrito a mano', () => {
    expect(urlPublicaDelPaquete('cancun-7d')).toBe(
      'https://www.viadca.app/paquetes/cancun-7d',
    );
    expect(URL_PUBLICA_POR_DEFECTO).toBe('https://www.viadca.app');
  });

  it('acepta otra base, que es lo que permite usar FRONTEND_URL', () => {
    expect(urlPublicaDelPaquete('x', 'https://staging.viadca.test')).toBe(
      'https://staging.viadca.test/paquetes/x',
    );
  });

  it('no duplica la barra si la base ya la trae', () => {
    expect(urlPublicaDelPaquete('x', 'https://a.test/')).toBe(
      'https://a.test/paquetes/x',
    );
  });
});

describe('alturaDeFila', () => {
  it('un texto vacío da la altura base', () => {
    expect(alturaDeFila('')).toBe(22);
  });

  it('un texto corto no baja de la altura base', () => {
    expect(alturaDeFila('hola')).toBe(22);
  });

  it('crece con la longitud', () => {
    expect(alturaDeFila('x'.repeat(200))).toBeGreaterThan(22);
  });

  it('tope de 150 en texto corto y 300 en texto largo', () => {
    const muyLargo = 'x'.repeat(10_000);

    expect(alturaDeFila(muyLargo, false)).toBe(150);
    expect(alturaDeFila(muyLargo, true)).toBe(300);
  });
});

describe('aclararColor', () => {
  it('aclarar el blanco lo deja en blanco', () => {
    expect(aclararColor('FFFFFF', 20)).toBe('ffffff');
  });

  it('aclarar el negro al 100 % lo lleva al blanco', () => {
    expect(aclararColor('000000', 100)).toBe('ffffff');
  });

  it('un porcentaje de 0 no cambia el color', () => {
    expect(aclararColor('1A73E8', 0)).toBe('1a73e8');
  });

  it('un porcentaje negativo oscurece, sin bajar de 0', () => {
    expect(aclararColor('000000', -50)).toBe('000000');
  });

  it('LIMITACIÓN CONSERVADA: espera el hex SIN almohadilla', () => {
    // parseInt('#FFFFFF', 16) da NaN, y los operadores de bits lo convierten en
    // 0, así que el color de entrada se pierde del todo.
    expect(aclararColor('#FFFFFF', 0)).toBe('000000');
  });
});
