import 'reflect-metadata';
import { Controller, Get, INestApplication, Query } from '@nestjs/common';
import { UseInterceptors } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import {
  CACHE_KEY_METADATA,
  CacheInterceptor,
  CacheModule,
  CacheTTL,
} from '@nestjs/cache-manager';
import * as request from 'supertest';
import { PaquetesPublicController } from '../src/paquetes/paquetes.controller';

/** Lo que devuelve el controlador sintético, para no leer `body` como `any`. */
interface RespuestaDePrueba {
  page: string;
  ejecucion: number;
}

const cuerpo = (res: { body: unknown }) => res.body as RespuestaDePrueba;

/**
 * La caché de `GET /paquetes/listado` tiene que distinguir las páginas.
 *
 * Esta prueba existe por un fallo que el cambio de contrato estuvo a punto de
 * introducir. La ruta llevaba `@CacheKey('paquetes:publico:simple')`, una clave
 * **constante**, que era correcta mientras la respuesta fuese siempre la misma.
 * Al aceptar `page` y `limit` deja de serlo: la primera página que se pidiera
 * quedaría guardada y se devolvería para todas las demás durante cinco minutos.
 *
 * El arreglo es quitar el `@CacheKey`. Entonces `CacheInterceptor` usa como
 * clave `httpAdapter.getRequestUrl(request)`, la URL completa con su query. Eso
 * es un detalle del paquete, no de este código, así que no basta con leerlo:
 * aquí se levanta un Nest de verdad y se comprueba el comportamiento.
 */
@Controller('prueba-cache')
class ControladorPaginado {
  /** Cuántas veces se ha ejecutado de verdad, sin servirse de la caché. */
  static ejecuciones = 0;

  @Get('listado')
  @UseInterceptors(CacheInterceptor)
  @CacheTTL(60_000)
  listado(@Query('page') page?: string) {
    ControladorPaginado.ejecuciones += 1;

    return { page: page ?? '1', ejecucion: ControladorPaginado.ejecuciones };
  }
}

describe('la caché en memoria distingue las páginas', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduloDePrueba = await Test.createTestingModule({
      imports: [CacheModule.register()],
      controllers: [ControladorPaginado],
    }).compile();

    app = moduloDePrueba.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  /** `getHttpServer()` devuelve `any`; se acota aquí, como en el otro e2e. */
  const servidor = () =>
    request(app.getHttpServer() as Parameters<typeof request>[0]);

  beforeEach(() => {
    ControladorPaginado.ejecuciones = 0;
  });

  it('dos páginas distintas no comparten entrada', async () => {
    const primera = await servidor()
      .get('/prueba-cache/listado?page=1')
      .expect(200);
    const segunda = await servidor()
      .get('/prueba-cache/listado?page=2')
      .expect(200);

    // Con la clave fija, la segunda habría devuelto `page: '1'`.
    expect(cuerpo(primera).page).toBe('1');
    expect(cuerpo(segunda).page).toBe('2');
    expect(ControladorPaginado.ejecuciones).toBe(2);
  });

  it('pedir dos veces la misma página sí la sirve de la caché', async () => {
    await servidor().get('/prueba-cache/listado?page=7').expect(200);
    const repetida = await servidor()
      .get('/prueba-cache/listado?page=7')
      .expect(200);

    // La caché sigue sirviendo para lo que servía: el manejador corre una vez.
    expect(ControladorPaginado.ejecuciones).toBe(1);
    expect(cuerpo(repetida).page).toBe('7');
  });

  it('también distingue `limit`, no solo `page`', async () => {
    const doce = await servidor()
      .get('/prueba-cache/listado?page=1&limit=12')
      .expect(200);
    const cien = await servidor()
      .get('/prueba-cache/listado?page=1&limit=100')
      .expect(200);

    expect(cuerpo(doce).ejecucion).not.toBe(cuerpo(cien).ejecucion);
    expect(ControladorPaginado.ejecuciones).toBe(2);
  });
});

/**
 * Y que la ruta real no haya recuperado una clave fija. Lo anterior demuestra
 * cómo se comporta el interceptor sin `@CacheKey`; esto demuestra que la ruta
 * que nos importa sigue sin tenerlo.
 */
describe('la ruta real no declara una clave de caché constante', () => {
  const reflector = new Reflector();

  it('GET /paquetes/listado no tiene @CacheKey', () => {
    const manejador = (
      PaquetesPublicController.prototype as unknown as Record<string, unknown>
    ).findAllPublicSimple;

    // Una clave constante aquí volvería a servir una página para todas. Si
    // alguien la repone, que sea viendo esto en rojo.
    expect(
      reflector.get<string | undefined>(CACHE_KEY_METADATA, manejador as never),
    ).toBeUndefined();
  });
});
