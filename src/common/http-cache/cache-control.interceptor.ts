import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable, tap } from 'rxjs';
import { CLAVE_POLITICA_CACHE, PoliticaCache } from './politica-cache';

/** Lo que se envía cuando no hay nada que cachear. */
export const SIN_ALMACENAR = 'no-store';

/**
 * Pone `Cache-Control` en todas las respuestas HTTP.
 *
 * **Cómo evita equivocarse de lado.** Escribe `no-store` *antes* de ejecutar el
 * handler y solo lo sustituye por la política declarada **si el handler termina
 * bien**. Así, tres casos que serían fáciles de pasar por alto salen seguros
 * solos:
 *
 *  - **Un error en una ruta cacheable.** Si `GET /paquetes/listado` lanza un
 *    500, la cabecera se queda en `no-store` en lugar de pedirle al mundo que
 *    guarde el error cinco minutos.
 *  - **Las rutas que escriben en `@Res()`.** Las exportaciones de Excel y PDF
 *    mandan la respuesta ellas mismas; cuando el interceptor vuelve a mirar, ya
 *    se han enviado las cabeceras. Como la conservadora se puso antes, salen con
 *    `no-store`, que es justo lo que se quiere para un documento con precios.
 *  - **Una ruta nueva.** Quien añada un endpoint y no diga nada obtiene
 *    `no-store`, no una caché silenciosa.
 *
 * Los métodos mutadores no admiten política: siempre `no-store`, aunque alguien
 * decore el controlador entero por descuido.
 */
@Injectable()
export class CacheControlInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(
    contexto: ExecutionContext,
    siguiente: CallHandler,
  ): Observable<unknown> {
    if (contexto.getType() !== 'http') {
      return siguiente.handle();
    }

    const http = contexto.switchToHttp();
    const peticion = http.getRequest<{ method?: string }>();
    const respuesta = http.getResponse<{
      setHeader(nombre: string, valor: string): void;
      headersSent?: boolean;
    }>();

    // Conservadora primero, siempre.
    respuesta.setHeader('Cache-Control', SIN_ALMACENAR);

    const metodo = peticion.method?.toUpperCase();
    const esLectura = metodo === 'GET' || metodo === 'HEAD';

    if (!esLectura) {
      return siguiente.handle();
    }

    const politica = this.reflector.getAllAndOverride<
      PoliticaCache | undefined
    >(CLAVE_POLITICA_CACHE, [contexto.getHandler(), contexto.getClass()]);

    if (!politica) {
      return siguiente.handle();
    }

    return siguiente.handle().pipe(
      tap(() => {
        if (respuesta.headersSent) {
          return;
        }

        respuesta.setHeader('Cache-Control', cabeceraDe(politica));

        if (politica.tipo === 'privada') {
          respuesta.setHeader('Vary', 'Authorization, Cookie');
        }
      }),
    );
  }
}

export function cabeceraDe(politica: PoliticaCache): string {
  const edad = Math.max(0, Math.trunc(politica.segundos));

  if (politica.tipo === 'publica') {
    return `public, max-age=${edad}`;
  }

  // `must-revalidate` para que, pasada la edad, el navegador pregunte en vez de
  // servir una copia vieja de datos que dependen de quién eres.
  return `private, max-age=${edad}, must-revalidate`;
}
