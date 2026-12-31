import { inspect } from 'node:util';
import { Logger } from '@nestjs/common';
import axios, { AxiosError, AxiosResponse } from 'axios';
import { GooglePlacesClient } from '../src/resenas/infrastructure/google-places.client';
import { configResenas, idDe, PLACE, SOLO_ESTRELLAS } from './resenas.dobles';

/**
 * Se sustituye el transporte de axios y no axios entero: así la URL, las
 * cabeceras y los errores son los de verdad. Importa sobre todo en los errores,
 * que es donde axios adjunta la clave.
 */

const CLAVE = 'CLAVE-SECRETA-123';

const RESENA_GOOGLE = {
  name: `places/${PLACE}/reviews/AbC`,
  relativePublishTimeDescription: 'Hace 2 meses',
  rating: 5,
  text: { text: 'Excelente servicio', languageCode: 'es' },
  originalText: { text: 'Great service', languageCode: 'en' },
  authorAttribution: {
    displayName: 'Ana P.',
    uri: 'https://google.test/autor',
    photoUri: 'https://google.test/foto',
  },
  publishTime: '2026-10-15T09:30:00Z',
  visitDate: { year: 2026, month: 9 },
  googleMapsUri: 'https://google.test/resena',
  flagContentUri: 'https://google.test/denuncia',
};

describe('GooglePlacesClient', () => {
  const adaptadorOriginal = axios.defaults.adapter;
  let avisos: jest.SpyInstance;
  let peticion: {
    url: string;
    cabeceras: Record<string, unknown>;
    limiteMs?: number;
  };

  /** `cuerpo` es lo que contesta Google. */
  function googleResponde(cuerpo: unknown, estado = 200) {
    axios.defaults.adapter = (config) => {
      peticion = {
        url: axios.getUri(config),
        cabeceras: { ...config.headers },
        limiteMs: config.timeout,
      };
      const respuesta: AxiosResponse = {
        data: cuerpo,
        status: estado,
        statusText: '',
        headers: {},
        config,
      };

      // Como los adaptadores de verdad: qué es un error lo decide la petición.
      return config.validateStatus?.(estado)
        ? Promise.resolve(respuesta)
        : Promise.reject(
            new AxiosError(
              `Request failed with status code ${estado}`,
              'ERR_BAD_REQUEST',
              config,
              null,
              respuesta,
            ),
          );
    };
  }

  const pedir = (placeId = PLACE) =>
    new GooglePlacesClient(configResenas({ apiKey: CLAVE })).obtenerLugar(
      placeId,
    );

  const pedirResenas = async (...reviews: object[]) => {
    googleResponde({ reviews });
    return (await pedir()).resenas;
  };

  beforeEach(() => {
    avisos = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(() => {
    axios.defaults.adapter = adaptadorOriginal;
    jest.restoreAllMocks();
  });

  it('pide en español, con la clave en la cabecera y no en la URL', async () => {
    googleResponde({});

    await pedir();

    expect(peticion.url).toBe(
      `https://places.googleapis.com/v1/places/${PLACE}?languageCode=es`,
    );
    expect(peticion.cabeceras['X-Goog-Api-Key']).toBe(CLAVE);
    expect(peticion.cabeceras['X-Goog-FieldMask']).toBe(
      'displayName,googleMapsUri,rating,userRatingCount,reviews',
    );
  });

  it('escapa el `place_id`: uno mal pegado no cambia la petición', async () => {
    googleResponde({});

    await pedir('a/b?c');

    expect(peticion.url).toBe(
      'https://places.googleapis.com/v1/places/a%2Fb%3Fc?languageCode=es',
    );
  });

  it('espera diez segundos: colgada, impediría todas las siguientes', async () => {
    googleResponde({});

    await pedir();

    expect(peticion.limiteMs).toBe(10_000);
  });

  describe('traduce la respuesta', () => {
    it('con todos los datos', async () => {
      googleResponde({
        displayName: { text: 'Viadca Viajes', languageCode: 'es' },
        googleMapsUri: 'https://google.test/perfil',
        rating: 4.6,
        userRatingCount: 87,
        reviews: [RESENA_GOOGLE],
      });

      await expect(pedir()).resolves.toEqual({
        datos: {
          placeId: PLACE,
          nombre: 'Viadca Viajes',
          calificacionMedia: 4.6,
          totalResenas: 87,
          urlPerfil: 'https://google.test/perfil',
        },
        resenas: [
          {
            resenaId: `places/${PLACE}/reviews/AbC`,
            placeId: PLACE,
            autorNombre: 'Ana P.',
            autorFotoUrl: 'https://google.test/foto',
            autorUrl: 'https://google.test/autor',
            calificacion: 5,
            texto: 'Excelente servicio',
            idioma: 'es',
            textoOriginal: 'Great service',
            idiomaOriginal: 'en',
            traducida: true,
            publicadoEn: new Date('2026-10-15T09:30:00Z'),
            mesVisita: '2026-09',
            url: 'https://google.test/resena',
            urlDenuncia: 'https://google.test/denuncia',
          },
        ],
      });
    });

    it('de un lugar sin reseñas ni estrellas', async () => {
      googleResponde({});

      await expect(pedir()).resolves.toEqual({
        datos: {
          placeId: PLACE,
          nombre: null,
          calificacionMedia: null,
          totalResenas: 0,
          urlPerfil: null,
        },
        resenas: [],
      });
    });

    it('de una reseña de solo estrellas', async () => {
      await expect(pedirResenas({ name: idDe(0), rating: 4 })).resolves.toEqual(
        [SOLO_ESTRELLAS],
      );
    });

    it.each([
      [
        'el mismo texto en `es` y `es-419`',
        {
          text: { text: 'Muy bien', languageCode: 'es' },
          originalText: { text: 'Muy bien', languageCode: 'es-419' },
        },
      ],
      ['si solo viene el original', { text: undefined }],
    ])('sin dar por traducido %s', async (_caso, cambios) => {
      const [resena] = await pedirResenas({ ...RESENA_GOOGLE, ...cambios });

      expect(resena.traducida).toBe(false);
    });

    it('sin inventar el mes de la visita si solo viene el año', async () => {
      const [resena] = await pedirResenas({
        ...RESENA_GOOGLE,
        visitDate: { year: 2026 },
      });

      expect(resena.mesVisita).toBeNull();
    });

    it.each([
      ['sin identificador', { name: undefined }],
      ['sin estrellas', { rating: undefined }],
      ['con cero estrellas', { rating: 0 }],
      ['con media estrella', { rating: 0.5 }],
      ['con seis estrellas', { rating: 6 }],
    ])(
      'descartando una reseña %s, no las demás, y lo avisa',
      async (_caso, defecto) => {
        const resenas = await pedirResenas(
          { ...RESENA_GOOGLE, ...defecto },
          { ...RESENA_GOOGLE, name: 'buena' },
          { ...RESENA_GOOGLE, name: 'otra' },
        );

        expect(resenas.map((r) => r.resenaId)).toEqual(['buena', 'otra']);
        expect(avisos).toHaveBeenCalledWith(expect.stringMatching(/: 1\.$/));
      },
    );
  });

  describe('cuando falla', () => {
    /** La respuesta real de Google a una clave inventada. */
    const CLAVE_RECHAZADA = {
      error: {
        code: 400,
        message: 'API key not valid. Please pass a valid API key.',
        status: 'INVALID_ARGUMENT',
      },
    };

    it('cuenta lo que dijo Google', async () => {
      googleResponde(CLAVE_RECHAZADA, 400);

      await expect(pedir()).rejects.toThrow(
        'Google respondió 400 INVALID_ARGUMENT: API key not valid. Please pass a valid API key.',
      );
    });

    it('aguanta un error sin el cuerpo de Google, como el de un proxy', async () => {
      googleResponde('<html>Bad Gateway</html>', 502);

      await expect(pedir()).rejects.toThrow(
        'Google respondió 502: Request failed with status code 502',
      );
    });

    it('distingue no haber podido contactar', async () => {
      axios.defaults.adapter = (config) =>
        Promise.reject(
          new AxiosError('getaddrinfo ENOTFOUND', 'ENOTFOUND', config),
        );

      await expect(pedir()).rejects.toThrow(
        'No se pudo contactar con Google: getaddrinfo ENOTFOUND',
      );
    });

    it('no deja la clave en el error, ni en el mensaje ni colgando de él', async () => {
      // Así contesta Google a una clave suspendida: con la clave dentro.
      googleResponde(
        {
          error: {
            code: 403,
            message: `Permission denied: Consumer 'api_key:${CLAVE}' has been suspended.`,
            status: 'PERMISSION_DENIED',
          },
        },
        403,
      );

      const error: unknown = await pedir().catch((e: unknown) => e);

      expect((error as Error).message).toBe(
        "Google respondió 403 PERMISSION_DENIED: Permission denied: Consumer 'api_key:***' has been suspended.",
      );
      expect(
        inspect(error, { depth: Infinity, showHidden: true }),
      ).not.toContain(CLAVE);
    });
  });
});
