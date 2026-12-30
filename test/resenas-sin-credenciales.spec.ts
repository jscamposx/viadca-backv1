import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { registrarEnvValidado, resenasConfig } from '../src/core/config';
import { validarEnv } from '../src/core/config/env.validation';
import { ResenasService } from '../src/resenas/application/resenas.service';
import { SincronizarResenasService } from '../src/resenas/application/sincronizar-resenas.service';
import {
  CacheEnMemoria,
  configResenas,
  DATOS,
  GoogleFalso,
  PLACE,
  PRODUCCION,
  RepositorioEnMemoria,
  resena,
} from './resenas.dobles';

type VariablesGoogle = {
  GOOGLE_PLACES_API_KEY?: string;
  GOOGLE_PLACE_ID?: string;
};

/** La configuración que sale de verdad de esas variables, en producción. */
function configCon(google: VariablesGoogle) {
  registrarEnvValidado(validarEnv({ ...PRODUCCION, ...google }));
  return resenasConfig();
}

const LISTADO_VACIO = {
  data: [],
  pagination: {
    currentPage: 1,
    totalPages: 1,
    totalItems: 0,
    itemsPerPage: 10,
    hasNextPage: false,
    hasPreviousPage: false,
  },
  resumen: {
    placeId: null,
    nombre: null,
    calificacionMedia: null,
    totalResenas: 0,
    urlPerfil: null,
    sincronizadoEn: null,
  },
};

describe('Reseñas sin credenciales de Google', () => {
  let repositorio: RepositorioEnMemoria;
  let google: GoogleFalso;
  let listado: ResenasService;
  let sincronizacion: SincronizarResenasService;
  let avisos: jest.SpyInstance;

  function montar(variables: VariablesGoogle) {
    const config = configResenas(configCon(variables));
    google = new GoogleFalso();
    listado = new ResenasService(repositorio, new CacheEnMemoria(), config);
    sincronizacion = new SincronizarResenasService(
      repositorio,
      google,
      listado,
      config,
    );
  }

  beforeEach(() => {
    avisos = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    repositorio = new RepositorioEnMemoria([resena(1)]);
    repositorio.resumen = { ...DATOS, sincronizadoEn: new Date(0) };
  });

  afterEach(() => jest.restoreAllMocks());

  it.each<[string, VariablesGoogle]>([
    ['sin ninguna', {}],
    [
      'con las dos vacías, como en `.env.example`',
      { GOOGLE_PLACES_API_KEY: '', GOOGLE_PLACE_ID: '' },
    ],
    ['solo con la clave', { GOOGLE_PLACES_API_KEY: 'clave' }],
    ['solo con el `place_id`', { GOOGLE_PLACE_ID: PLACE }],
    [
      'con la clave en blanco',
      { GOOGLE_PLACES_API_KEY: '  ', GOOGLE_PLACE_ID: PLACE },
    ],
  ])(
    '%s, arranca, avisa una vez y no llama a Google',
    async (_caso, variables) => {
      montar(variables);

      sincronizacion.onApplicationBootstrap();

      await expect(sincronizacion.sincronizarSiToca()).resolves.toEqual({
        estado: 'sin-credenciales',
      });
      await expect(sincronizacion.sincronizarAhora()).resolves.toEqual({
        estado: 'sin-credenciales',
      });
      expect(google.llamadas).toHaveLength(0);
      // Al arrancar, no en cada comprobación diaria.
      expect(avisos).toHaveBeenCalledTimes(1);
    },
  );

  it('con las dos está configurado, sin los espacios que se cuelan al pegarlas', () => {
    expect(
      configCon({
        GOOGLE_PLACES_API_KEY: ' clave ',
        GOOGLE_PLACE_ID: `${PLACE}\n`,
      }),
    ).toEqual({ apiKey: 'clave', placeId: PLACE, configurado: true });
  });

  describe('el listado', () => {
    it.each<[string, VariablesGoogle]>([
      ['sin `place_id`', {}],
      ['con el `place_id` vacío', { GOOGLE_PLACE_ID: '' }],
    ])(
      '%s sale vacío, con la forma de siempre y sin ir a la base de datos',
      async (_caso, variables) => {
        montar(variables);

        await expect(listado.listar(1, 10)).resolves.toEqual(LISTADO_VACIO);
        expect(repositorio.lecturas).toBe(0);
      },
    );

    it('sale igual con credenciales, mientras no haya terminado la primera sincronización', async () => {
      repositorio = new RepositorioEnMemoria();
      montar({ GOOGLE_PLACES_API_KEY: 'clave', GOOGLE_PLACE_ID: PLACE });

      await expect(listado.listar(1, 10)).resolves.toEqual(LISTADO_VACIO);
    });

    it('si solo falta la clave, sigue sirviendo las reseñas guardadas', async () => {
      montar({ GOOGLE_PLACE_ID: PLACE });

      const { data, resumen } = await listado.listar(1, 10);

      expect(data).toHaveLength(1);
      expect(resumen.calificacionMedia).toBe(4.6);
    });
  });
});
