import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { TokenService } from '../token.service';

/**
 * Exige un token válido.
 *
 * Antes dependía de `UsuariosService`, y por eso los cinco módulos que usan un
 * guard arrastraban `UsuariosModule` entero. Ahora depende de `TokenService`,
 * que solo sabe de JWT.
 *
 * El token se acepta por cabecera `Authorization` o por cookie `access_token`,
 * en ese orden: es el comportamiento que ya había y el frontend usa ambos.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(protected readonly tokenService: TokenService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const token = this.extraerToken(request);

    if (!token) {
      throw new UnauthorizedException('Token de acceso requerido');
    }

    // `verificar` ya lanza UnauthorizedException si el token no sirve.
    request.user = this.tokenService.verificar(token);

    return true;
  }

  protected extraerToken(request: {
    headers?: { authorization?: string };
    cookies?: { access_token?: string };
  }): string | undefined {
    const cabecera = request.headers?.authorization;

    if (cabecera?.startsWith('Bearer ')) {
      return cabecera.substring(7);
    }

    return request.cookies?.access_token;
  }
}
