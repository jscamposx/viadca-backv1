import 'reflect-metadata';
import { Controller, Get, INestApplication, Post, Res } from '@nestjs/common';
import { APP_INTERCEPTOR, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { Response } from 'express';
import * as request from 'supertest';
import { CacheControlInterceptor } from '../src/common/http-cache/cache-control.interceptor';
import {
  CachePrivada,
  CachePublica,
  CLAVE_POLITICA_CACHE,
  PoliticaCache,
} from '../src/common/http-cache/politica-cache';
import {
  PaquetesPublicController,
  PaquetesController,
} from '../src/paquetes/paquetes.controller';
import { ContactoController } from '../src/contacto/presentation/contacto.controller';

/**
 * Las pruebas unitarias del interceptor usan una respuesta falsa, así que
 * demuestran que la lógica es correcta y **no** que esté enchufada. Esto
 * levanta un Nest de verdad con el interceptor registrado como `APP_INTERCEPTOR`
 * y mira las cabeceras que salen por HTTP, que es lo que verá un navegador.
 *
 * El controlador es sintético a propósito: los reales piden base de datos, y lo
 * que aquí se comprueba es el cableado, no sus consultas. Que los decoradores
 * estén en las rutas reales se comprueba aparte, leyendo sus metadatos.
 */
@Controller('prueba')
class ControladorDePrueba {
  @Get('publica')
  @CachePublica(300)
  publica() {
    return { ok: true };
  }

  @Get('privada')
  @CachePrivada(60)
  privada() {
    return { ok: true };
  }

  @Get('sin-declarar')
  sinDeclarar() {
    return { ok: true };
  }

  @Get('revienta')
  @CachePublica(300)
  revienta() {
    throw new Error('revienta');
  }

  @Get('con-res')
  @CachePublica(300)
  conRes(@Res() res: Response) {
    res.status(200).send('crudo');
  }

  @Post('mutadora')
  @CachePublica(300)
  mutadora() {
    return { ok: true };
  }
}

describe('Cache-Control de extremo a extremo', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [ControladorDePrueba],
      providers: [
        { provide: APP_INTERCEPTOR, useClass: CacheControlInterceptor },
      ],
    }).compile();

    app = modulo.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  /** `getHttpServer()` devuelve `any`; se acota aquí y no en seis llamadas. */
  const servidor = () =>
    request(app.getHttpServer() as Parameters<typeof request>[0]);

  it('la ruta pública sale cacheable por intermediarios', async () => {
    const res = await servidor().get('/prueba/publica');

    expect(res.headers['cache-control']).toBe('public, max-age=300');
    expect(res.headers.vary).toBeUndefined();
  });

  it('la privada sale solo para el navegador, y con Vary', async () => {
    const res = await servidor().get('/prueba/privada');

    expect(res.headers['cache-control']).toBe(
      'private, max-age=60, must-revalidate',
    );
    expect(res.headers.vary).toBe('Authorization, Cookie');
  });

  it('una ruta que no declara nada sale con no-store', async () => {
    const res = await servidor().get('/prueba/sin-declarar');

    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('un 500 en ruta cacheable no se queda cacheable', async () => {
    const res = await servidor().get('/prueba/revienta');

    expect(res.status).toBe(500);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('una ruta que escribe en @Res se queda en no-store', async () => {
    const res = await servidor().get('/prueba/con-res');

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('un POST no se cachea aunque lo declare', async () => {
    const res = await servidor().post('/prueba/mutadora');

    expect(res.headers['cache-control']).toBe('no-store');
  });
});

/**
 * Que la política esté puesta **en las rutas que se eligieron y en ninguna
 * más**. Se lee de los controladores reales sin levantarlos, porque lo que se
 * comprueba es dónde está el decorador, no qué devuelve la consulta.
 */
describe('las rutas reales que optan por cachear', () => {
  const reflector = new Reflector();

  function politicaDe(
    prototipo: object,
    metodo: string,
  ): PoliticaCache | undefined {
    const fn = (prototipo as Record<string, unknown>)[metodo];

    return reflector.get<PoliticaCache | undefined>(
      CLAVE_POLITICA_CACHE,
      fn as never,
    );
  }

  it('GET /paquetes/listado es pública, 300 s como su caché en memoria', () => {
    expect(
      politicaDe(PaquetesPublicController.prototype, 'findAllPublicSimple'),
    ).toEqual({ tipo: 'publica', segundos: 300 });
  });

  it('GET /paquetes/:codigoUrl es privada: su cuerpo depende de quién pregunta', () => {
    expect(
      politicaDe(PaquetesPublicController.prototype, 'findOneByCodigoUrl'),
    ).toEqual({ tipo: 'privada', segundos: 60 });
  });

  it('GET /contacto es pública', () => {
    expect(politicaDe(ContactoController.prototype, 'get')).toEqual({
      tipo: 'publica',
      segundos: 300,
    });
  });

  /**
   * El listado de administración exige `AdminGuard` (en la clase), pero eso no
   * lo hace cacheable: su cuerpo solo lo puede ver un administrador, así que
   * una política de caché lo dejaría en manos de cualquier intermediario que
   * esté por el camino. Esta prueba existe para que nadie se la ponga «de paso».
   */
  it.each([
    ['findAll'],
    ['findOne'],
    ['getStats'],
    ['getDeleted'],
    ['generateExcel'],
    ['generatePDF'],
  ])('admin/paquetes %s NO declara política', (metodo) => {
    expect(politicaDe(PaquetesController.prototype, metodo)).toBeUndefined();
  });
});
