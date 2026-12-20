import 'reflect-metadata';
import { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { firstValueFrom, of, throwError } from 'rxjs';
import {
  CacheControlInterceptor,
  SIN_ALMACENAR,
  cabeceraDe,
} from '../src/common/http-cache/cache-control.interceptor';
import {
  CLAVE_POLITICA_CACHE,
  CachePrivada,
  CachePublica,
  PoliticaCache,
} from '../src/common/http-cache/politica-cache';

/**
 * Lo que estas pruebas fijan es **el lado al que se equivoca** el interceptor.
 *
 * Una política de caché mal puesta no se nota: la respuesta es correcta y el
 * fallo es que alguien más se la queda. Así que lo que hay que pinchar no es el
 * caso bonito —una ruta pública con su `max-age`— sino los cuatro en los que la
 * cabecera tiene que degradarse sola: error, `@Res()`, método mutador y ruta sin
 * declarar nada.
 */
describe('CacheControlInterceptor', () => {
  interface Respuesta {
    setHeader: jest.Mock;
    headersSent: boolean;
  }

  function montar(opciones: {
    metodo?: string;
    politica?: PoliticaCache;
    headersSent?: boolean;
  }) {
    const respuesta: Respuesta = {
      setHeader: jest.fn(),
      headersSent: opciones.headersSent ?? false,
    };

    const contexto = {
      getType: () => 'http',
      switchToHttp: () => ({
        getRequest: () => ({ method: opciones.metodo ?? 'GET' }),
        getResponse: () => respuesta,
      }),
      getHandler: () => function handler() {},
      getClass: () => class Controlador {},
    } as unknown as ExecutionContext;

    const reflector = {
      getAllAndOverride: () => opciones.politica,
    } as unknown as Reflector;

    return {
      respuesta,
      interceptor: new CacheControlInterceptor(reflector),
      contexto,
    };
  }

  /** Los valores de `Cache-Control` que se escribieron, en orden. */
  function cacheControl(respuesta: Respuesta): string[] {
    return respuesta.setHeader.mock.calls
      .filter(([nombre]) => nombre === 'Cache-Control')
      .map(([, valor]) => valor as string);
  }

  const manejador = (valor: unknown = { ok: true }): CallHandler => ({
    handle: () => of(valor),
  });

  describe('el valor por defecto es no almacenar', () => {
    it('una ruta que no declara nada sale con no-store', async () => {
      const { interceptor, contexto, respuesta } = montar({});

      await firstValueFrom(interceptor.intercept(contexto, manejador()));

      expect(cacheControl(respuesta)).toEqual([SIN_ALMACENAR]);
    });

    it('no pone Vary si no hay política', async () => {
      const { interceptor, contexto, respuesta } = montar({});

      await firstValueFrom(interceptor.intercept(contexto, manejador()));

      expect(respuesta.setHeader).not.toHaveBeenCalledWith(
        'Vary',
        expect.anything(),
      );
    });
  });

  describe('una ruta declarada se sirve con su política', () => {
    it('pública: public y max-age, sin Vary', async () => {
      const { interceptor, contexto, respuesta } = montar({
        politica: { tipo: 'publica', segundos: 300 },
      });

      await firstValueFrom(interceptor.intercept(contexto, manejador()));

      expect(cacheControl(respuesta)).toEqual([
        SIN_ALMACENAR,
        'public, max-age=300',
      ]);
      expect(respuesta.setHeader).not.toHaveBeenCalledWith(
        'Vary',
        expect.anything(),
      );
    });

    it('privada: private, must-revalidate y Vary con las dos vías del token', async () => {
      const { interceptor, contexto, respuesta } = montar({
        politica: { tipo: 'privada', segundos: 60 },
      });

      await firstValueFrom(interceptor.intercept(contexto, manejador()));

      expect(cacheControl(respuesta)).toEqual([
        SIN_ALMACENAR,
        'private, max-age=60, must-revalidate',
      ]);
      // `extraerToken` lee la cabecera Authorization y, si no la hay, la cookie
      // `access_token`: el Vary tiene que nombrar las dos.
      expect(respuesta.setHeader).toHaveBeenCalledWith(
        'Vary',
        'Authorization, Cookie',
      );
    });

    it('HEAD se trata como GET', async () => {
      const { interceptor, contexto, respuesta } = montar({
        metodo: 'HEAD',
        politica: { tipo: 'publica', segundos: 300 },
      });

      await firstValueFrom(interceptor.intercept(contexto, manejador()));

      expect(cacheControl(respuesta)).toContain('public, max-age=300');
    });
  });

  describe('los cuatro casos en los que tiene que degradarse sola', () => {
    it('un error en una ruta cacheable NO se queda cacheable', async () => {
      const { interceptor, contexto, respuesta } = montar({
        politica: { tipo: 'publica', segundos: 300 },
      });

      const fallo: CallHandler = {
        handle: () => throwError(() => new Error('revienta')),
      };

      await expect(
        firstValueFrom(interceptor.intercept(contexto, fallo)),
      ).rejects.toThrow('revienta');

      // Si esto llegara a incluir `public, max-age=300`, un 500 se quedaría
      // cacheado cinco minutos en cada intermediario que lo viera.
      expect(cacheControl(respuesta)).toEqual([SIN_ALMACENAR]);
    });

    it('si el handler ya mandó las cabeceras (@Res), se queda en no-store', async () => {
      const { interceptor, contexto, respuesta } = montar({
        politica: { tipo: 'publica', segundos: 300 },
        headersSent: true,
      });

      await firstValueFrom(interceptor.intercept(contexto, manejador()));

      // Es el caso de las exportaciones de Excel y PDF, que escriben la
      // respuesta ellas mismas.
      expect(cacheControl(respuesta)).toEqual([SIN_ALMACENAR]);
    });

    it.each(['POST', 'PATCH', 'PUT', 'DELETE'])(
      '%s nunca se cachea, aunque la política lo diga',
      async (metodo) => {
        const { interceptor, contexto, respuesta } = montar({
          metodo,
          politica: { tipo: 'publica', segundos: 300 },
        });

        await firstValueFrom(interceptor.intercept(contexto, manejador()));

        expect(cacheControl(respuesta)).toEqual([SIN_ALMACENAR]);
      },
    );

    it('fuera de HTTP no toca nada', async () => {
      const respuesta: Respuesta = { setHeader: jest.fn(), headersSent: false };
      const contexto = {
        getType: () => 'rpc',
        switchToHttp: () => ({
          getRequest: () => ({ method: 'GET' }),
          getResponse: () => respuesta,
        }),
        getHandler: () => function h() {},
        getClass: () => class C {},
      } as unknown as ExecutionContext;

      const interceptor = new CacheControlInterceptor({
        getAllAndOverride: () => ({ tipo: 'publica', segundos: 300 }),
      } as unknown as Reflector);

      await firstValueFrom(interceptor.intercept(contexto, manejador()));

      expect(respuesta.setHeader).not.toHaveBeenCalled();
    });
  });

  describe('cabeceraDe', () => {
    it('no emite max-age negativo', () => {
      expect(cabeceraDe({ tipo: 'publica', segundos: -5 })).toBe(
        'public, max-age=0',
      );
    });

    it('trunca los decimales: max-age es un entero en segundos', () => {
      expect(cabeceraDe({ tipo: 'publica', segundos: 300.9 })).toBe(
        'public, max-age=300',
      );
    });
  });

  /**
   * Los decoradores guardan la forma que el interceptor luego lee. Si alguien
   * cambia una de las dos mitades, esto lo caza antes que un navegador.
   */
  describe('los decoradores guardan lo que el interceptor espera', () => {
    function metadatosDe(decorador: MethodDecorator): unknown {
      class Falso {
        metodo() {}
      }
      const descriptor = Object.getOwnPropertyDescriptor(
        Falso.prototype,
        'metodo',
      )!;
      decorador(Falso.prototype, 'metodo', descriptor);

      return Reflect.getMetadata(
        CLAVE_POLITICA_CACHE,
        descriptor.value as object,
      );
    }

    it('CachePublica', () => {
      expect(metadatosDe(CachePublica(300))).toEqual({
        tipo: 'publica',
        segundos: 300,
      });
    });

    it('CachePrivada', () => {
      expect(metadatosDe(CachePrivada(60))).toEqual({
        tipo: 'privada',
        segundos: 60,
      });
    });
  });
});
