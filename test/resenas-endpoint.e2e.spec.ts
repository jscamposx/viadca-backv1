import 'reflect-metadata';
import {
  INestApplication,
  Logger,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { CacheModule } from '@nestjs/cache-manager';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import * as request from 'supertest';
import { TokenService } from '../src/auth/token.service';
import { CacheControlInterceptor } from '../src/common/http-cache/cache-control.interceptor';
import { ResenasConfig } from '../src/core/config';
import { UsuarioRol } from '../src/entities/usuario.entity';
import { CacheManagerAdapter } from '../src/infrastructure/cache/cache-manager.adapter';
import { ResenasService } from '../src/resenas/application/resenas.service';
import { SincronizarResenasService } from '../src/resenas/application/sincronizar-resenas.service';
import {
  ResenasGooglePort,
  ResenasRepositoryPort,
} from '../src/resenas/domain/resena';
import { ResenasPaginadasDto } from '../src/resenas/presentation/dto/resenas-respuesta.dto';
import {
  ResenasAdminController,
  ResenasController,
} from '../src/resenas/presentation/resenas.controller';
import { CachePort } from '../src/shared/ports/cache.port';
import {
  configResenas,
  DATOS,
  GoogleFalso,
  idDe,
  PLACE,
  RepositorioEnMemoria,
  resena,
} from './resenas.dobles';

/**
 * Las rutas de reseñas en un Nest de verdad: controladores, guard, caché y
 * validación reales. Solo son falsos Google, la base de datos y el token.
 */
describe('Reseñas por HTTP', () => {
  let app: INestApplication;
  let repositorio: RepositorioEnMemoria;
  let google: GoogleFalso;

  async function levantar(config: Partial<ResenasConfig> = {}) {
    repositorio = new RepositorioEnMemoria(
      [1, 2, 3, 4, 5, 6, 7].map((n) => resena(n)),
    );
    // Recién sincronizado, para que el arranque no cambie los datos.
    repositorio.resumen = { ...DATOS, sincronizadoEn: new Date() };
    google = new GoogleFalso();

    const modulo = await Test.createTestingModule({
      imports: [
        CacheModule.register(),
        ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
      ],
      controllers: [ResenasController, ResenasAdminController],
      providers: [
        ResenasService,
        SincronizarResenasService,
        { provide: ResenasRepositoryPort, useValue: repositorio },
        { provide: ResenasGooglePort, useValue: google },
        { provide: CachePort, useClass: CacheManagerAdapter },
        { provide: ConfigService, useValue: configResenas(config) },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_INTERCEPTOR, useClass: CacheControlInterceptor },
        {
          provide: TokenService,
          useValue: {
            verificar: (token: string) => {
              if (token === 'token-de-admin') return { rol: UsuarioRol.ADMIN };
              if (token === 'token-de-usuario')
                return { rol: UsuarioRol.USUARIO };
              throw new UnauthorizedException();
            },
          },
        },
      ],
    }).compile();

    app = modulo.createNestApplication();
    // Las opciones de `main.ts` que afectan a estas rutas.
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();
  }

  beforeEach(async () => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    await levantar();
  });

  afterEach(async () => {
    await app.close();
    jest.restoreAllMocks();
  });

  const servidor = () =>
    request(app.getHttpServer() as Parameters<typeof request>[0]);

  const listar = async (query = '') => {
    const respuesta = await servidor().get(`/resenas${query}`).expect(200);
    return respuesta.body as ResenasPaginadasDto;
  };

  const idsDe = async (query: string) =>
    (await listar(query)).data.map((r) => r.id);

  const sincronizar = (token = 'token-de-admin') =>
    servidor()
      .post('/admin/resenas/sincronizar')
      .set('Authorization', `Bearer ${token}`);

  describe('GET /resenas', () => {
    it('devuelve `{ data, pagination }` y el resumen para las estrellas', async () => {
      const cuerpo = await listar('?page=2&limit=3');

      expect(Object.keys(cuerpo).sort()).toEqual([
        'data',
        'pagination',
        'resumen',
      ]);
      expect(cuerpo.data[0]).toEqual({
        id: idDe(4),
        autor: 'Autor 4',
        autorFotoUrl: 'https://google.test/foto/4',
        autorPerfilUrl: 'https://google.test/autor/4',
        calificacion: 5,
        texto: 'texto 4',
        idioma: 'es',
        textoOriginal: 'text 4',
        idiomaOriginal: 'en',
        traducida: true,
        publicadoEn: '2026-01-04T00:00:00.000Z',
        mesVisita: '2025-12',
        url: 'https://google.test/resena/4',
        urlDenuncia: 'https://google.test/denuncia/4',
      });
      expect(cuerpo.pagination).toEqual({
        currentPage: 2,
        totalPages: 3,
        totalItems: 7,
        itemsPerPage: 3,
        hasNextPage: true,
        hasPreviousPage: true,
      });
      expect(cuerpo.resumen).toEqual({
        placeId: PLACE,
        nombre: 'Viadca',
        calificacionMedia: 4.6,
        // 87 y no 7: son las que cuenta Google, no las guardadas.
        totalResenas: 87,
        urlPerfil: 'https://google.test/perfil',
        sincronizadoEn: repositorio.resumen!.sincronizadoEn.toISOString(),
      });
    });

    it('sin parámetros da la primera página, de diez', async () => {
      const { pagination } = await listar();

      expect(pagination).toMatchObject({ currentPage: 1, itemsPerPage: 10 });
    });

    it('siete reseñas de siete en siete son una página, no dos', async () => {
      const { pagination } = await listar('?limit=7');

      expect(pagination).toMatchObject({ totalPages: 1, hasNextPage: false });
    });

    it('deja pedir hasta cien por página', async () => {
      const { pagination } = await listar('?limit=100');

      expect(pagination.itemsPerPage).toBe(100);
    });

    /**
     * La segunda vuelta sale de la caché. En este repo ya hubo una clave fija en
     * una ruta paginada, y todas las páginas devolvían la primera.
     */
    it('cada página es la suya, también cuando sale de la caché', async () => {
      for (let vuelta = 1; vuelta <= 2; vuelta++) {
        expect(await idsDe('?page=1&limit=3')).toEqual([1, 2, 3].map(idDe));
        expect(await idsDe('?page=2&limit=3')).toEqual([4, 5, 6].map(idDe));
        expect(await idsDe('?page=3&limit=3')).toEqual([7].map(idDe));
        expect(await idsDe('?page=1&limit=2')).toEqual([1, 2].map(idDe));
      }

      expect(repositorio.lecturas).toBe(4);
    });

    it('la guarda una hora', async () => {
      const ahora = Date.now();
      const reloj = jest.spyOn(Date, 'now');
      const lecturasTras = async (minutos: number) => {
        reloj.mockReturnValue(ahora + minutos * 60_000);
        await listar();
        return repositorio.lecturas;
      };

      expect(await lecturasTras(0)).toBe(1);
      expect(await lecturasTras(59)).toBe(1);
      expect(await lecturasTras(61)).toBe(2);
    });

    it('un parámetro inventado no crea otra copia de la misma página', async () => {
      await listar('?page=1');
      await listar('?page=1&_t=123');
      await listar('?page=1&utm_source=correo');

      expect(repositorio.lecturas).toBe(1);
    });

    it('guarda las 50 últimas páginas, pidan las que pidan', async () => {
      for (let page = 1; page <= 52; page++) await listar(`?page=${page}`);

      await listar('?page=3');
      await listar('?page=52');
      expect(repositorio.lecturas).toBe(52);

      await listar('?page=2');
      expect(repositorio.lecturas).toBe(53);
    });

    it('una página que caduca cada hora sigue en caché al cabo de los días', async () => {
      const inicio = Date.now();

      for (let hora = 1; hora <= 51; hora++) {
        jest.spyOn(Date, 'now').mockReturnValue(inicio + hora * 3_600_001);
        await listar();
      }

      await listar();
      expect(repositorio.lecturas).toBe(51);
    });

    it('una página que no existe sale vacía, no es un error', async () => {
      const { data, pagination } = await listar('?page=99');

      expect(data).toEqual([]);
      expect(pagination).toMatchObject({ totalItems: 7, hasNextPage: false });
    });

    it.each([
      'limit=101',
      'limit=0',
      'limit=-1',
      'limit=1.5',
      'limit=muchas',
      'page=0',
      'page=',
      // Estas dos, sin validar, son un `OFFSET` que MySQL no entiende: un 500.
      'page=1.05',
      'page=1e30',
      'page=1&page=2',
    ])('rechaza `?%s` con un 400', async (query) => {
      await servidor().get(`/resenas?${query}`).expect(400);
    });

    it('deja que la guarde cualquiera durante una hora, pero no un error', async () => {
      await servidor()
        .get('/resenas')
        .expect('Cache-Control', 'public, max-age=3600');
      await servidor()
        .get('/resenas?page=0')
        .expect('Cache-Control', 'no-store');
    });
  });

  it('cada ruta pone su límite de peticiones por minuto', async () => {
    await servidor()
      .get('/resenas')
      .expect('X-RateLimit-Limit', '100')
      .expect('X-RateLimit-Reset', '60');
    await sincronizar()
      .expect('X-RateLimit-Limit', '10')
      .expect('X-RateLimit-Reset', '60');
  });

  describe('POST /admin/resenas/sincronizar', () => {
    it('solo la puede llamar un administrador', async () => {
      await servidor().post('/admin/resenas/sincronizar').expect(401);
      await sincronizar('inventado').expect(401);
      await sincronizar('token-de-usuario').expect(403);
      expect(google.llamadas).toHaveLength(0);

      await sincronizar('token-de-admin').expect(200);
      expect(google.llamadas).toHaveLength(1);
    });

    it('cuenta lo que ha hecho, y se ve al momento en el listado', async () => {
      expect((await listar()).pagination.totalItems).toBe(7);

      for (const nueva of [8, 9]) {
        google.respuesta = {
          datos: { ...DATOS, totalResenas: 80 + nueva },
          resenas: [resena(7), resena(nueva)],
        };

        await sincronizar().expect(200, {
          estado: 'sincronizado',
          nuevas: 1,
          actualizadas: 1,
        });

        const { pagination, resumen } = await listar();
        expect(pagination.totalItems).toBe(nueva);
        expect(resumen.totalResenas).toBe(80 + nueva);
      }
    });

    it('502 con el motivo si falla Google', async () => {
      google.respuesta = new Error('Google respondió 403 PERMISSION_DENIED');

      const respuesta = await sincronizar().expect(502);

      expect((respuesta.body as Error).message).toBe(
        'Google respondió 403 PERMISSION_DENIED',
      );
    });

    it('409 si ya hay otra en curso', async () => {
      let responder = () => {};
      google.espera = new Promise((listo) => (responder = listo));

      const estados = [sincronizar(), sincronizar()].map((peticion) =>
        peticion.then((respuesta) => respuesta.status),
      );

      // Una de las dos espera a Google; la otra contesta sin esperarlo.
      await expect(Promise.race(estados)).resolves.toBe(409);
      responder();
      expect((await Promise.all(estados)).sort()).toEqual([200, 409]);
    });

    it('503 si no hay credenciales', async () => {
      await app.close();
      await levantar({ apiKey: undefined, configurado: false });

      await sincronizar().expect(503);
    });
  });
});
