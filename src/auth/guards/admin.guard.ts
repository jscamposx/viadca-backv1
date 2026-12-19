import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { UsuarioRol } from '../../entities/usuario.entity';
import { AuthGuard } from './auth.guard';

/**
 * Exige un token válido **y** rol de administrador.
 *
 * Extiende `AuthGuard` en lugar de repetir la extracción del token, así que un
 * cambio en cómo se lee el token (cabecera, cookie) vale para los dos.
 */
@Injectable()
export class AdminGuard extends AuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    // Si el token falta o no es válido, esto ya lanza; no hace falta
    // comprobar el valor devuelto.
    super.canActivate(context);

    const request = context.switchToHttp().getRequest();

    if (request.user?.rol !== UsuarioRol.ADMIN) {
      throw new ForbiddenException(
        'Acceso denegado. Se requieren permisos de administrador',
      );
    }

    return true;
  }
}
