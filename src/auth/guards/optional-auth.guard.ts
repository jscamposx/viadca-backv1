import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { TokenService } from '../token.service';
import { AuthGuard } from './auth.guard';

/**
 * Autenticación opcional: si hay token válido deja el usuario en la petición,
 * y si no, deja pasar con `request.user = null`.
 *
 * Es lo que permite que un paquete público se sirva igual a un visitante
 * anónimo y a un usuario identificado, sin duplicar el endpoint.
 *
 * Reutiliza `extraerToken` de `AuthGuard` para que el token se lea igual en los
 * tres guards. Lo que cambia es solo qué se hace cuando falta o no vale.
 */
@Injectable()
export class OptionalAuthGuard extends AuthGuard implements CanActivate {
  constructor(tokenService: TokenService) {
    super(tokenService);
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const token = this.extraerToken(request);

    if (!token) {
      request.user = null;
      return true;
    }

    try {
      request.user = this.tokenService.verificar(token);
    } catch {
      // Un token inválido no bloquea: se trata igual que no traer ninguno. Es
      // deliberado — si no, un token caducado daría 401 en una ruta pública.
      request.user = null;
    }

    return true;
  }
}
