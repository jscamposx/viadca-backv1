import { aplicarCamposActualizables } from '../src/paquetes/domain/campos-actualizables';

/**
 * Lo que estas pruebas fijan es la diferencia entre «no enviar un campo» y
 * «enviarlo como null», que es la razón de que `update` no pueda reutilizar la
 * lógica de valores por defecto de `create`.
 */

const aplicar = (cuerpo: Record<string, unknown>) =>
  aplicarCamposActualizables({ cuerpo, detalles: { ...cuerpo } });

describe('aplicarCamposActualizables', () => {
  describe('la distinción que importa en un PATCH', () => {
    it('enviar null borra el campo', () => {
      expect(aplicar({ notas: null }).notas).toBeNull();
    });

    it('no enviar el campo lo deja fuera del objeto', () => {
      // Si no está en el resultado, `merge` no toca esa columna.
      expect('notas' in aplicar({ titulo: 'x' })).toBe(false);
    });

    it('enviar un valor lo aplica', () => {
      expect(aplicar({ notas: 'algo' }).notas).toBe('algo');
    });
  });

  describe('descuento', () => {
    it('no sigue la regla de los demás: null acaba en 0', () => {
      // La columna no admite nulo.
      expect(aplicar({ descuento: null }).descuento).toBe(0);
    });

    it('ausente también acaba en 0', () => {
      expect(aplicar({}).descuento).toBe(0);
    });

    it('un valor presente se respeta', () => {
      expect(aplicar({ descuento: 300 }).descuento).toBe(300);
    });
  });

  describe('copia directa', () => {
    it.each(['incluye', 'no_incluye', 'requisitos', 'anticipo', 'notas'])(
      '%s conserva el null que se envíe',
      (campo) => {
        expect(aplicar({ [campo]: null })[campo]).toBeNull();
      },
    );
  });

  describe('copia nulificando', () => {
    it.each(['precio_vuelo', 'precio_hospedaje', 'personas'])(
      '%s pasa por ?? null',
      (campo) => {
        expect(aplicar({ [campo]: null })[campo]).toBeNull();
        expect(aplicar({ [campo]: 1500 })[campo]).toBe(1500);
      },
    );

    it('ASIMETRÍA CONSERVADA: el ?? null solo difiere con undefined', () => {
      // `anticipo` se copia tal cual y `precio_vuelo` pasa por `?? null`, lo
      // que solo cambia algo si el valor es undefined. Y como la clave tiene
      // que estar presente para entrar aquí, eso en JSON no se puede expresar:
      // la asimetría es inocua hoy. Queda fijada para que se vea si deja de
      // serlo.
      const r = aplicarCamposActualizables({
        cuerpo: { anticipo: undefined, precio_vuelo: undefined },
        detalles: {},
      });

      expect(r.anticipo).toBeUndefined();
      expect(r.precio_vuelo).toBeNull();
    });
  });

  describe('moneda', () => {
    it('se aplica si viene con valor', () => {
      expect(aplicar({ moneda: 'USD' }).moneda).toBe('USD');
    });

    it.each([null, '', 0])(
      'con %p NO se aplica: no borra la moneda que ya tuviera',
      (valor) => {
        const r = aplicarCamposActualizables({
          cuerpo: { moneda: valor },
          detalles: {},
        });

        expect('moneda' in r).toBe(false);
      },
    );
  });

  it('no muta los objetos de entrada', () => {
    const cuerpo = { notas: 'x' };
    const detalles = {};

    aplicarCamposActualizables({ cuerpo, detalles });

    expect(detalles).toEqual({});
    expect(cuerpo).toEqual({ notas: 'x' });
  });
});
