import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { ResenasService } from '../src/resenas/application/resenas.service';
import { SincronizarResenasService } from '../src/resenas/application/sincronizar-resenas.service';
import {
  ResenasGooglePort,
  ResenasRepositoryPort,
} from '../src/resenas/domain/resena';
import { CachePort } from '../src/shared/ports/cache.port';
import {
  CacheEnMemoria,
  configResenas,
  DATOS,
  GoogleFalso,
  idDe,
  RepositorioEnMemoria,
  resena,
} from './resenas.dobles';

const MS_POR_DIA = 24 * 60 * 60 * 1000;

function montar() {
  const google = new GoogleFalso();
  const repositorio = new RepositorioEnMemoria();
  const config = configResenas();
  const listado = new ResenasService(repositorio, new CacheEnMemoria(), config);
  const servicio = new SincronizarResenasService(
    repositorio,
    google,
    listado,
    config,
  );

  return { servicio, google, repositorio, listado };
}

/** El arranque no espera a la sincronización, así que la prueba tiene que hacerlo. */
const loQueQuedaPendiente = () => new Promise((listo) => setImmediate(listo));

describe('Sincronización de las reseñas de Google', () => {
  let registroDeErrores: jest.SpyInstance;

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    registroDeErrores = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('acumula: añade las nuevas, actualiza las repetidas y conserva las demás', async () => {
    const { servicio, google, repositorio } = montar();

    await expect(servicio.sincronizarAhora()).resolves.toEqual({
      estado: 'sincronizado',
      nuevas: 2,
      actualizadas: 0,
    });

    // Un mes después Google ya no manda la 2: solo entrega 5 y van rotando.
    google.respuesta = {
      datos: DATOS,
      resenas: [resena(1, { texto: 'editada' }), resena(3)],
    };

    await expect(servicio.sincronizarAhora()).resolves.toEqual({
      estado: 'sincronizado',
      nuevas: 1,
      actualizadas: 1,
    });

    const { resenas } = await repositorio.listarResenas('', 0, 100);
    expect(resenas.map((r) => [r.resenaId, r.texto])).toEqual([
      [idDe(1), 'editada'],
      [idDe(2), 'texto 2'],
      [idDe(3), 'texto 3'],
    ]);
  });

  describe('la media de estrellas', () => {
    it('es la de Google, no la de las reseñas guardadas', async () => {
      const { servicio, google, repositorio } = montar();
      google.respuesta = {
        datos: { ...DATOS, calificacionMedia: 4.6, totalResenas: 87 },
        resenas: [
          resena(1, { calificacion: 1 }),
          resena(2, { calificacion: 1 }),
        ],
      };

      await servicio.sincronizarAhora();

      expect(repositorio.resumen).toMatchObject({
        calificacionMedia: 4.6,
        totalResenas: 87,
      });
    });

    it('se queda en `null` si Google no la da, no en cero estrellas', async () => {
      const { servicio, google, repositorio } = montar();
      google.respuesta = {
        datos: { ...DATOS, calificacionMedia: null, totalResenas: 0 },
        resenas: [],
      };

      await servicio.sincronizarAhora();

      expect(repositorio.resumen?.calificacionMedia).toBeNull();
    });
  });

  describe('una vez al mes', () => {
    it.each([
      [29, 'al-dia', 0],
      [30, 'sincronizado', 1],
      [75, 'sincronizado', 1],
    ])(
      'a los %i días de la última: %s',
      async (dias, estado, llamadasEsperadas) => {
        const { servicio, google, repositorio } = montar();
        repositorio.resumen = {
          ...DATOS,
          sincronizadoEn: new Date(Date.now() - dias * MS_POR_DIA),
        };

        await expect(servicio.sincronizarSiToca()).resolves.toMatchObject({
          estado,
        });
        expect(google.llamadas).toHaveLength(llamadasEsperadas);
      },
    );

    it('a mano no mira cuándo fue la última', async () => {
      const { servicio, google, repositorio } = montar();
      repositorio.resumen = { ...DATOS, sincronizadoEn: new Date() };

      await servicio.sincronizarAhora();

      expect(google.llamadas).toHaveLength(1);
    });

    /**
     * Cuatro meses con el planificador de verdad y el reloj acelerado. Empiezan
     * en enero para pasar por febrero: con un cron mensual, el 1 de marzo solo
     * habrían pasado 28 días y no se sincronizaría hasta abril.
     */
    it('en cuatro meses no se salta ninguno', async () => {
      jest.useFakeTimers({
        now: new Date(2027, 0, 1),
        doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'],
      });
      const google = new GoogleFalso();

      const modulo = await Test.createTestingModule({
        imports: [ScheduleModule.forRoot()],
        providers: [
          SincronizarResenasService,
          ResenasService,
          { provide: ResenasRepositoryPort, useClass: RepositorioEnMemoria },
          { provide: ResenasGooglePort, useValue: google },
          { provide: CachePort, useClass: CacheEnMemoria },
          { provide: ConfigService, useValue: configResenas() },
        ],
      }).compile();
      await modulo.init();
      await jest.advanceTimersByTimeAsync(120 * MS_POR_DIA);
      await modulo.close();

      // Con el final como última fecha: si el cron no disparase nunca habría una
      // sola llamada, la del arranque, y ningún hueco que medir.
      const fechas = [...google.llamadas, Date.now()];
      const dias = fechas
        .slice(1)
        .map((fecha, i) => (fecha - fechas[i]) / MS_POR_DIA);

      expect(Math.max(...dias)).toBeLessThan(32);
      expect(Math.min(...dias.slice(0, -1))).toBeGreaterThanOrEqual(30);
      // Tarda un segundo; el margen es para una máquina muy cargada.
    }, 30_000);
  });

  describe('cuando algo falla', () => {
    it('si falla Google, da el motivo y lo reintenta en la siguiente comprobación', async () => {
      const { servicio, google, repositorio } = montar();
      const buena = google.respuesta;
      google.respuesta = new Error('Google respondió 503');

      await expect(servicio.sincronizarSiToca()).resolves.toEqual({
        estado: 'fallo-google',
        motivo: 'Google respondió 503',
      });
      expect(repositorio.resumen).toBeNull();
      expect(registroDeErrores).toHaveBeenCalledWith(
        expect.stringContaining('Google respondió 503'),
      );

      google.respuesta = buena;
      await expect(servicio.sincronizarSiToca()).resolves.toMatchObject({
        estado: 'sincronizado',
      });
    });

    it.each(['upsertResenas', 'guardarResumen'] as const)(
      'si falla la base de datos en `%s`, no apunta la fecha y se puede reintentar',
      async (metodo) => {
        const { servicio, repositorio } = montar();
        jest
          .spyOn(repositorio, metodo)
          .mockRejectedValueOnce(new Error('ECONNREFUSED'));

        await expect(servicio.sincronizarSiToca()).rejects.toThrow(
          'ECONNREFUSED',
        );
        expect(repositorio.resumen).toBeNull();

        await expect(servicio.sincronizarSiToca()).resolves.toMatchObject({
          estado: 'sincronizado',
        });
      },
    );
  });

  // Tres y no dos: la segunda, al salir, podría soltar el cerrojo de la primera.
  it('tres a la vez llaman a Google una sola vez', async () => {
    const { servicio, google } = montar();

    const resultados = await Promise.all([
      servicio.sincronizarSiToca(),
      servicio.sincronizarAhora(),
      servicio.sincronizarAhora(),
    ]);

    expect(resultados.map((r) => r.estado)).toEqual([
      'sincronizado',
      'en-curso',
      'en-curso',
    ]);
    expect(google.llamadas).toHaveLength(1);
  });

  describe('no deja datos viejos en la caché del listado', () => {
    it('si alguien lo pide a mitad de la sincronización', async () => {
      const { servicio, repositorio, listado } = montar();
      jest
        .spyOn(repositorio, 'guardarResumen')
        .mockImplementation(async (resumen) => {
          await listado.listar(1, 10);
          repositorio.resumen = resumen;
        });

      await servicio.sincronizarAhora();

      const { resumen } = await listado.listar(1, 10);
      expect(resumen.calificacionMedia).toBe(4.6);
    });

    it('si alguien lo pidió antes y la respuesta llega después', async () => {
      const { servicio, repositorio, listado } = montar();
      let responder = () => {};
      const respuesta = new Promise<void>((listo) => (responder = listo));
      jest
        .spyOn(repositorio, 'listarResenas')
        .mockImplementationOnce(async () => {
          await respuesta;
          return { resenas: [], total: 0 };
        });

      const lectura = listado.listar(1, 10);
      await servicio.sincronizarAhora();
      responder();
      await lectura;

      const { data } = await listado.listar(1, 10);
      expect(data).toHaveLength(2);
    });
  });

  describe('al arrancar', () => {
    it('se pone al día si hace más de un mes', async () => {
      const { servicio, google, repositorio } = montar();
      repositorio.resumen = {
        ...DATOS,
        sincronizadoEn: new Date(Date.now() - 40 * MS_POR_DIA),
      };

      servicio.onApplicationBootstrap();
      await loQueQuedaPendiente();

      expect(google.llamadas).toHaveLength(1);
    });

    it('no espera a que termine', () => {
      const { servicio } = montar();

      // Si devolviera la promesa, Nest la esperaría antes de abrir el puerto.
      expect(servicio.onApplicationBootstrap()).toBeUndefined();
    });

    it('una base de datos caída se registra, no tumba el proceso', async () => {
      const { servicio, repositorio } = montar();
      jest
        .spyOn(repositorio, 'obtenerResumen')
        .mockRejectedValue(new Error('ECONNREFUSED'));

      servicio.onApplicationBootstrap();
      await loQueQuedaPendiente();

      expect(registroDeErrores).toHaveBeenCalledWith(
        expect.stringContaining('ECONNREFUSED'),
      );
    });
  });
});
