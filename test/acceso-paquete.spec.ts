import {
  PaqueteConsultable,
  puedeAcceder,
} from '../src/paquetes/domain/acceso-paquete';
import {
  apareceEnListados,
  bastaConTenerElEnlace,
  exigeAutorizacion,
  normalizarTipoAcceso,
  notificaAAutorizados,
  TIPOS_DE_ACCESO,
} from '../src/paquetes/domain/tipo-acceso';

/**
 * Pruebas de caracterización: fijan lo que el código hace **hoy**, antes de
 * mover nada. Es el requisito que la Fase 4 declara como no negociable, y
 * viene de la lección de la Fase 0 (el único spec que existía nunca se había
 * ejecutado, y estaba roto).
 *
 * Cada caso está contrastado contra `canUserAccessPaquete` tal como estaba en
 * `paquetes.service.ts:1568`, incluido lo que no me parece buena idea pero es
 * el comportamiento actual.
 */

const paquete = (
  campos: Partial<PaqueteConsultable> = {},
): PaqueteConsultable => ({
  activo: true,
  tipoAcceso: 'publico',
  usuariosAutorizados: [],
  ...campos,
});

describe('puedeAcceder', () => {
  describe('paquete inactivo', () => {
    it('se rechaza sea cual sea el tipo de acceso', () => {
      for (const tipo of TIPOS_DE_ACCESO) {
        expect(puedeAcceder(paquete({ activo: false, tipoAcceso: tipo }))).toBe(
          false,
        );
      }
    });

    it('se rechaza incluso para un admin', () => {
      // El orden importa: `activo` se mira ANTES que el rol, así que un admin
      // tampoco ve un paquete desactivado por esta vía. Es el comportamiento
      // actual y se conserva.
      expect(
        puedeAcceder(paquete({ activo: false, tipoAcceso: 'privado' }), {
          id: 'u1',
          rol: 'admin',
        }),
      ).toBe(false);
    });
  });

  describe("tipo 'publico'", () => {
    it('lo ve cualquiera, sin identificarse', () => {
      expect(puedeAcceder(paquete({ tipoAcceso: 'publico' }))).toBe(true);
    });
  });

  describe("tipo 'link-privado'", () => {
    it('lo ve quien tiene el enlace, sin identificarse', () => {
      // Este es el punto que más se malentiende: 'link-privado' NO pide login.
      // Lo privado es que no sale en listados.
      expect(puedeAcceder(paquete({ tipoAcceso: 'link-privado' }))).toBe(true);
    });

    it('no requiere estar en la lista de autorizados', () => {
      expect(
        puedeAcceder(
          paquete({ tipoAcceso: 'link-privado', usuariosAutorizados: [] }),
          { id: 'ajeno' },
        ),
      ).toBe(true);
    });
  });

  describe("tipo 'privado'", () => {
    const privado = (autorizados: string[]) =>
      paquete({
        tipoAcceso: 'privado',
        usuariosAutorizados: autorizados.map((id) => ({ id })),
      });

    it('rechaza a quien no está identificado', () => {
      expect(puedeAcceder(privado(['u1']))).toBe(false);
    });

    it('acepta a un usuario de la lista', () => {
      expect(puedeAcceder(privado(['u1', 'u2']), { id: 'u2' })).toBe(true);
    });

    it('rechaza a un usuario que no está en la lista', () => {
      expect(puedeAcceder(privado(['u1']), { id: 'u3' })).toBe(false);
    });

    it('acepta a un admin aunque no esté en la lista', () => {
      expect(puedeAcceder(privado(['u1']), { id: 'otro', rol: 'admin' })).toBe(
        true,
      );
    });

    it('rechaza a un admin SIN id, porque la falta de id se mira primero', () => {
      // Comportamiento actual: el `if (!userId) return false` va antes que la
      // comprobación de rol. Un rol sin id no debería darse, pero si se da,
      // esto es lo que pasa.
      expect(puedeAcceder(privado(['u1']), { rol: 'admin' })).toBe(false);
    });

    it('tolera que la lista de autorizados sea null', () => {
      expect(
        puedeAcceder(
          paquete({ tipoAcceso: 'privado', usuariosAutorizados: null }),
          { id: 'u1' },
        ),
      ).toBe(false);
    });
  });

  describe('tipo de acceso ausente o desconocido', () => {
    it.each([null, undefined, '', 'cualquier-cosa'])(
      'con %p se trata como publico',
      (valor) => {
        // Esto reproduce el `paquete.tipoAcceso || 'publico'` que había en cada
        // sitio. Ante la duda lo seguro sería 'privado', pero cambiarlo
        // volvería invisibles paquetes que hoy se ven: es decisión de producto.
        expect(puedeAcceder(paquete({ tipoAcceso: valor }))).toBe(true);
      },
    );
  });
});

describe('reglas de TipoAcceso', () => {
  it('solo publico aparece en listados', () => {
    expect(apareceEnListados('publico')).toBe(true);
    expect(apareceEnListados('link-privado')).toBe(false);
    expect(apareceEnListados('privado')).toBe(false);
  });

  it('publico y link-privado se ven con solo tener el enlace', () => {
    expect(bastaConTenerElEnlace('publico')).toBe(true);
    expect(bastaConTenerElEnlace('link-privado')).toBe(true);
    expect(bastaConTenerElEnlace('privado')).toBe(false);
  });

  it('solo privado exige autorización', () => {
    expect(exigeAutorizacion('privado')).toBe(true);
    expect(exigeAutorizacion('link-privado')).toBe(false);
    expect(exigeAutorizacion('publico')).toBe(false);
  });

  it('solo privado notifica a los autorizados', () => {
    // A 'link-privado' no se le notifica: cualquiera con la URL entra, así que
    // no hay acceso que conceder a nadie.
    expect(notificaAAutorizados('privado')).toBe(true);
    expect(notificaAAutorizados('link-privado')).toBe(false);
    expect(notificaAAutorizados('publico')).toBe(false);
  });

  describe('normalizarTipoAcceso', () => {
    it.each(TIPOS_DE_ACCESO)('deja pasar %s', (tipo) => {
      expect(normalizarTipoAcceso(tipo)).toBe(tipo);
    });

    it.each([null, undefined, '', 'PUBLICO', 'otro'])(
      'convierte %p en publico',
      (valor) => {
        expect(normalizarTipoAcceso(valor)).toBe('publico');
      },
    );
  });
});
