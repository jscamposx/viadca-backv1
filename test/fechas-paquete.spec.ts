import { BadRequestException } from '@nestjs/common';
import {
  calcularDuracionDias,
  leerFechaLocal,
  leerRangoDeFechas,
} from '../src/paquetes/domain/fechas-paquete';
import { conValoresPorDefecto } from '../src/paquetes/domain/valores-por-defecto';

/**
 * Caracterización de las dos piezas puras que estaban dentro de `create`.
 * Antes, llegar hasta ellas pedía una transacción y siete repositorios.
 */

describe('leerFechaLocal', () => {
  it('respeta el día escrito, sin desplazarlo por la zona horaria', () => {
    // El motivo de construir la fecha con (año, mes, día) en vez de pasar la
    // cadena a `new Date()`: esa la interpretaría como UTC y en un servidor al
    // oeste de Greenwich el 7 de marzo se volvería el 6.
    const fecha = leerFechaLocal('2026-03-07');

    expect(fecha.getFullYear()).toBe(2026);
    expect(fecha.getMonth()).toBe(2); // marzo, con enero = 0
    expect(fecha.getDate()).toBe(7);
  });

  it('da una fecha inválida con un texto que no lo es', () => {
    expect(isNaN(leerFechaLocal('no-es-fecha').getTime())).toBe(true);
  });

  it('no revienta con cadena vacía', () => {
    expect(isNaN(leerFechaLocal('').getTime())).toBe(true);
  });
});

describe('calcularDuracionDias', () => {
  it('un viaje de ida y vuelta el mismo día dura 1 día', () => {
    const dia = new Date(2026, 2, 7);

    expect(calcularDuracionDias(dia, dia)).toBe(1);
  });

  it('cuenta los dos extremos', () => {
    // Del 7 al 10 son 4 días: 7, 8, 9 y 10.
    expect(
      calcularDuracionDias(new Date(2026, 2, 7), new Date(2026, 2, 10)),
    ).toBe(4);
  });

  it('una semana completa da 8 días', () => {
    expect(
      calcularDuracionDias(new Date(2026, 2, 1), new Date(2026, 2, 8)),
    ).toBe(8);
  });

  it('usa valor absoluto, así que el orden invertido da lo mismo', () => {
    const a = new Date(2026, 2, 1);
    const b = new Date(2026, 2, 10);

    expect(calcularDuracionDias(b, a)).toBe(calcularDuracionDias(a, b));
  });

  it('cruzar el cambio de hora no desplaza la cuenta', () => {
    // En España el cambio es el último domingo de marzo (29 en 2026), y ese día
    // tiene 23 horas. Con `ceil` la cuenta no se va.
    expect(
      calcularDuracionDias(new Date(2026, 2, 28), new Date(2026, 2, 30)),
    ).toBe(3);
  });
});

describe('leerRangoDeFechas', () => {
  it('devuelve inicio, fin y duración', () => {
    const rango = leerRangoDeFechas('2026-03-07', '2026-03-10');

    expect(rango.inicio.getDate()).toBe(7);
    expect(rango.fin.getDate()).toBe(10);
    expect(rango.duracionDias).toBe(4);
  });

  it('acepta que inicio y fin sean el mismo día', () => {
    expect(leerRangoDeFechas('2026-03-07', '2026-03-07').duracionDias).toBe(1);
  });

  it('rechaza un fin anterior al inicio, con el mensaje de siempre', () => {
    // El texto llega al cliente en el cuerpo del 400, así que es contrato.
    expect(() => leerRangoDeFechas('2026-03-10', '2026-03-07')).toThrow(
      'La fecha de fin debe ser posterior a la fecha de inicio',
    );
  });

  it.each([
    ['no-es-fecha', '2026-03-10'],
    ['2026-03-07', 'tampoco'],
    ['', ''],
  ])('rechaza fechas inválidas (%p, %p)', (inicio, fin) => {
    expect(() => leerRangoDeFechas(inicio, fin)).toThrow('Fechas inválidas');
  });

  it('lanza BadRequestException, no un Error cualquiera', () => {
    expect(() => leerRangoDeFechas('x', 'y')).toThrow(BadRequestException);
  });

  /**
   * La incoherencia entre endpoints, fijada a propósito.
   *
   * `create` compara `fin < inicio` y `update` compara `fin <= inicio`, así que
   * hoy se puede CREAR un paquete de un solo día pero no ACTUALIZARLO
   * manteniendo esa fecha. Estas dos pruebas conservan cada comportamiento; si
   * alguien decide unificarlos, una de ellas fallará y obligará a decidir
   * cuál es el correcto en vez de cambiarlo por accidente.
   */
  describe('mismo día: create y update NO validan igual', () => {
    it('permitirMismoDia true (create) lo acepta', () => {
      expect(
        leerRangoDeFechas('2026-03-07', '2026-03-07', {
          permitirMismoDia: true,
        }).duracionDias,
      ).toBe(1);
    });

    it('permitirMismoDia false (update) lo rechaza con 400', () => {
      expect(() =>
        leerRangoDeFechas('2026-03-07', '2026-03-07', {
          permitirMismoDia: false,
        }),
      ).toThrow('La fecha de fin debe ser posterior a la fecha de inicio');
    });

    it('por defecto se comporta como create', () => {
      expect(() => leerRangoDeFechas('2026-03-07', '2026-03-07')).not.toThrow();
    });
  });
});

describe('conValoresPorDefecto', () => {
  it('descuento ausente va a 0, no a null', () => {
    // La columna no admite nulo, de ahí la distinción con el resto.
    expect(conValoresPorDefecto({}).descuento).toBe(0);
    expect(conValoresPorDefecto({ descuento: null }).descuento).toBe(0);
    expect(conValoresPorDefecto({ descuento: undefined }).descuento).toBe(0);
  });

  it('respeta un descuento que sí viene, incluido el 0', () => {
    expect(conValoresPorDefecto({ descuento: 500 }).descuento).toBe(500);
    expect(conValoresPorDefecto({ descuento: 0 }).descuento).toBe(0);
  });

  it.each([
    'incluye',
    'no_incluye',
    'requisitos',
    'anticipo',
    'precio_vuelo',
    'precio_hospedaje',
    'personas',
    'notas',
  ])('%s ausente queda como null explícito', (campo) => {
    expect(conValoresPorDefecto({})[campo]).toBeNull();
  });

  it('un null que ya venía se respeta tal cual', () => {
    expect(conValoresPorDefecto({ notas: null }).notas).toBeNull();
  });

  it('no pisa un valor presente', () => {
    expect(conValoresPorDefecto({ notas: 'algo' }).notas).toBe('algo');
  });

  it.each([{}, { moneda: null }, { moneda: undefined }])(
    'moneda cae a MXN desde %p',
    (entrada) => {
      expect(conValoresPorDefecto(entrada).moneda).toBe('MXN');
    },
  );

  it('respeta la moneda que venga', () => {
    expect(conValoresPorDefecto({ moneda: 'USD' }).moneda).toBe('USD');
  });

  it('no muta el objeto de entrada', () => {
    // El original mutaba `paqueteData`; esto devuelve una copia, así que deja
    // de importar en qué orden se llame.
    const entrada = { titulo: 'Cancún' };

    conValoresPorDefecto(entrada);

    expect(entrada).toEqual({ titulo: 'Cancún' });
  });

  it('conserva los campos que no gestiona', () => {
    expect(conValoresPorDefecto({ titulo: 'Cancún' }).titulo).toBe('Cancún');
  });
});
