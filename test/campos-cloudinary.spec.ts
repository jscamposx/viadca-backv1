import {
  camposCloudinariaParaNueva,
  resolverCampoCloudinary,
} from '../src/paquetes/domain/campos-cloudinary';

/**
 * Prueba de caracterización en el sentido estricto: el oráculo es el ternario
 * anidado original, copiado literalmente de `prepareImagesForSave`.
 *
 * Se comparan las dos implementaciones sobre todas las combinaciones de
 * entrada, porque lo que parecía una simplificación obvia resultó no serlo: al
 * reducirlo a «si no es cloudinary, null» cambiaban 32 de 80 casos.
 */

/** El código tal como estaba, para contrastar. No se toca. */
const ternarioOriginal = (
  tipoDelDto: string | undefined,
  valorDelDto: string | null | undefined,
  valorExistente: string | null | undefined,
) =>
  tipoDelDto === 'cloudinary'
    ? valorDelDto || valorExistente
    : valorExistente && tipoDelDto !== 'cloudinary'
      ? null
      : valorExistente;

const TIPOS = ['cloudinary', 'url', 'google_places_url', 'base64', undefined];
const VALORES = ['abc', '', null, undefined];

describe('resolverCampoCloudinary', () => {
  it('coincide con el ternario original en las 80 combinaciones', () => {
    const diferencias: unknown[] = [];

    for (const tipo of TIPOS) {
      for (const delDto of VALORES) {
        for (const existente of VALORES) {
          const nuevo = resolverCampoCloudinary(tipo, delDto, existente);
          const viejo = ternarioOriginal(tipo, delDto, existente);

          if (nuevo !== viejo) {
            diferencias.push({ tipo, delDto, existente, nuevo, viejo });
          }
        }
      }
    }

    expect(diferencias).toEqual([]);
  });

  describe('la rama que parece redundante y no lo es', () => {
    it('devuelve null cuando había un valor y el tipo deja de ser cloudinary', () => {
      expect(resolverCampoCloudinary('url', 'nuevo', 'viejo')).toBeNull();
    });

    it('conserva undefined en vez de ponerlo a null', () => {
      // Es la diferencia que importa: para TypeORM `undefined` significa «no
      // toques esta columna» y `null` significa «ponla a NULL». Devolver null
      // aquí escribiría en la base de datos donde antes no se escribía.
      expect(
        resolverCampoCloudinary('url', 'nuevo', undefined),
      ).toBeUndefined();
    });

    it('conserva la cadena vacía en vez de ponerla a null', () => {
      expect(resolverCampoCloudinary('url', 'nuevo', '')).toBe('');
    });
  });

  describe('cuando el dto sí es de cloudinary', () => {
    it('prefiere el valor del dto', () => {
      expect(resolverCampoCloudinary('cloudinary', 'nuevo', 'viejo')).toBe(
        'nuevo',
      );
    });

    it('cae al valor existente si el dto no trae ninguno', () => {
      expect(resolverCampoCloudinary('cloudinary', null, 'viejo')).toBe(
        'viejo',
      );
      expect(resolverCampoCloudinary('cloudinary', '', 'viejo')).toBe('viejo');
    });
  });
});

describe('camposCloudinariaParaNueva', () => {
  it('conserva ambos campos si viene de cloudinary', () => {
    expect(
      camposCloudinariaParaNueva({
        tipo: 'cloudinary',
        cloudinary_public_id: 'pid',
        cloudinary_url: 'https://x/y.jpg',
      }),
    ).toEqual({
      cloudinary_public_id: 'pid',
      cloudinary_url: 'https://x/y.jpg',
    });
  });

  it.each(['url', 'google_places_url', 'base64', undefined])(
    'pone ambos a null para el tipo %p',
    (tipo) => {
      expect(
        camposCloudinariaParaNueva({
          tipo,
          cloudinary_public_id: 'pid',
          cloudinary_url: 'url',
        }),
      ).toEqual({ cloudinary_public_id: null, cloudinary_url: null });
    },
  );

  it('null, no undefined, cuando es de cloudinary pero sin datos', () => {
    expect(camposCloudinariaParaNueva({ tipo: 'cloudinary' })).toEqual({
      cloudinary_public_id: null,
      cloudinary_url: null,
    });
  });
});
