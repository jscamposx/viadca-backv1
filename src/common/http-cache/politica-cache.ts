import { SetMetadata } from '@nestjs/common';

/**
 * Política de `Cache-Control` de una ruta.
 *
 * **El valor por defecto es no almacenar, y es lo importante de este archivo.**
 * Hoy la aplicación no envía ninguna cabecera de caché, y eso no significa «no
 * cachear»: ante una respuesta a un `GET` sin `Cache-Control` ni `Expires`, un
 * intermediario puede aplicar una heurística propia y guardarla igualmente.
 * Entre las rutas sin cabecera hay listados de administración y documentos con
 * precios, así que el defecto seguro es `no-store` y cachear se pide a mano.
 *
 * Lo contrario —cachear por defecto y excluir a mano— habría puesto el fallo
 * del lado caro: olvidar una exclusión expone datos, olvidar una inclusión solo
 * deja de ahorrar trabajo.
 */

export const CLAVE_POLITICA_CACHE = 'politica-cache-http';

export type PoliticaCache =
  { tipo: 'publica'; segundos: number } | { tipo: 'privada'; segundos: number };

/**
 * Cacheable por cualquiera, intermediarios incluidos.
 *
 * Solo para respuestas que son **idénticas para todo el mundo**. Si el cuerpo
 * cambia según quién pregunte —aunque sea solo a veces—, esto es un agujero:
 * una caché compartida serviría a un visitante anónimo lo que guardó para un
 * usuario identificado. Para ese caso está `CachePrivada`.
 */
export const CachePublica = (segundos: number) =>
  SetMetadata(CLAVE_POLITICA_CACHE, {
    tipo: 'publica',
    segundos,
  } satisfies PoliticaCache);

/**
 * Cacheable **solo por el navegador de quien pide**, nunca por un intermediario.
 *
 * Para respuestas que dependen de la identidad. Añade
 * `Vary: Authorization, Cookie` porque el token viaja por cualquiera de las dos
 * vías (`extraerToken` lee la cabecera `Authorization` y, si no, la cookie
 * `access_token`): sin ese `Vary`, una caché que sí respete `private` podría
 * seguir devolviendo la respuesta del usuario anterior en el mismo navegador.
 */
export const CachePrivada = (segundos: number) =>
  SetMetadata(CLAVE_POLITICA_CACHE, {
    tipo: 'privada',
    segundos,
  } satisfies PoliticaCache);
