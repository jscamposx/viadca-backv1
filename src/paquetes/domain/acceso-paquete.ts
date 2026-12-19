import {
  bastaConTenerElEnlace,
  normalizarTipoAcceso,
  TipoAcceso,
} from './tipo-acceso';

/**
 * Lo mínimo que hay que saber de un paquete para decidir si alguien lo ve.
 *
 * No es la entidad: es lo que la regla necesita. Así la decisión se puede
 * probar sin construir un `Paquete` con sus diez relaciones.
 */
export interface PaqueteConsultable {
  activo: boolean;
  tipoAcceso: string | null | undefined;
  usuariosAutorizados?: { id: string }[] | null;
}

/** Quién pregunta. `undefined` es un visitante sin identificar. */
export interface Solicitante {
  id?: string;
  rol?: string;
}

/**
 * Si este solicitante puede ver este paquete.
 *
 * Es la misma decisión que tomaba `canUserAccessPaquete`, sin la consulta a la
 * base de datos. El orden de las comprobaciones se conserva tal cual, porque
 * importa: un paquete inactivo se rechaza **antes** de mirar el tipo de acceso,
 * así que un admin tampoco ve un paquete desactivado por esta vía.
 */
export function puedeAcceder(
  paquete: PaqueteConsultable,
  solicitante: Solicitante = {},
): boolean {
  if (!paquete.activo) {
    return false;
  }

  const tipo: TipoAcceso = normalizarTipoAcceso(paquete.tipoAcceso);

  // 'publico' y 'link-privado': basta con haber llegado hasta aquí.
  if (bastaConTenerElEnlace(tipo)) {
    return true;
  }

  // A partir de aquí es 'privado'.
  if (!solicitante.id) {
    return false;
  }

  if (solicitante.rol === 'admin') {
    return true;
  }

  return (
    paquete.usuariosAutorizados?.some((u) => u.id === solicitante.id) ?? false
  );
}
