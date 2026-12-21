/**
 * Tipo de acceso de un paquete, con sus reglas.
 *
 * Hoy estas reglas se deciden en **cinco sitios** de `paquetes.service.ts`:
 * `canUserAccessPaquete`, la puerta de notificación de `create`, la de
 * `update`, el filtro de `findAllPublicSimple` y las dos ramas de
 * `findAllForUser`. Cada una vuelve a escribir qué significa 'link-privado',
 * y el `tipoAcceso || 'publico'` aparece repetido por todas partes.
 *
 * Que estén aquí significa que añadir un cuarto tipo es cambiar este archivo,
 * no buscar los cinco sitios y acertar en todos.
 */

export const TIPOS_DE_ACCESO = ['publico', 'privado', 'link-privado'] as const;

export type TipoAcceso = (typeof TIPOS_DE_ACCESO)[number];

/**
 * La columna tiene `default: 'publico'` pero es `varchar`, no enum, así que
 * puede traer cualquier cosa de filas antiguas. El servicio hacía
 * `paquete.tipoAcceso || 'publico'` en cada sitio; esto es lo mismo, una vez.
 *
 * Importante: un valor desconocido cae a 'publico', que es el comportamiento
 * actual. No es lo que yo elegiría —ante la duda, lo seguro sería 'privado'—
 * pero cambiarlo aquí volvería invisibles paquetes que hoy se ven, así que es
 * una decisión de producto, no de refactor.
 */
export function normalizarTipoAcceso(
  valor: string | null | undefined,
): TipoAcceso {
  return TIPOS_DE_ACCESO.includes(valor as TipoAcceso)
    ? (valor as TipoAcceso)
    : 'publico';
}

/** Aparece en los listados públicos. Solo 'publico'. */
export function apareceEnListados(tipo: TipoAcceso): boolean {
  return tipo === 'publico';
}

/**
 * Se puede ver teniendo la URL, sin estar identificado.
 *
 * 'link-privado' es justo eso: no sale en listados, pero quien tiene el enlace
 * entra sin login.
 */
export function bastaConTenerElEnlace(tipo: TipoAcceso): boolean {
  return tipo === 'publico' || tipo === 'link-privado';
}

/** Exige usuario identificado y en la lista de autorizados (o admin). */
export function exigeAutorizacion(tipo: TipoAcceso): boolean {
  return tipo === 'privado';
}

/**
 * Se avisa por correo a los usuarios autorizados.
 *
 * Solo 'privado': a 'link-privado' no se notifica porque cualquiera con la URL
 * entra, así que no hay a quién conceder nada.
 */
export function notificaAAutorizados(tipo: TipoAcceso): boolean {
  return tipo === 'privado';
}
