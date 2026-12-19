import { UsuarioRol } from '../entities/usuario.entity';

/**
 * Contenido del token de acceso.
 *
 * Vivía dentro de `usuarios.service.ts`, así que cualquiera que necesitara leer
 * el usuario de la petición tenía que importar de ese archivo de 504 líneas.
 */
export interface JwtPayload {
  sub: string;
  usuario: string;
  correo: string;
  rol: UsuarioRol;
  email_verificado: boolean;
}
