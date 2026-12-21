import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as jwt from 'jsonwebtoken';
import { AuthConfig } from '../core/config';
import { JwtPayload } from './jwt-payload';

/**
 * Firma y verificación de tokens de acceso.
 *
 * Esta clase existe por una razón muy concreta: `verifyToken` era un método de
 * `UsuariosService`, y como `AuthGuard` lo necesitaba, **los cinco módulos que
 * usan un guard tenían que importar `UsuariosModule` entero** — con sus 504
 * líneas, su repositorio de usuarios y su servicio de correo detrás.
 *
 * Y lo que el guard necesita es esto:
 *
 * ```ts
 * jwt.verify(token, secreto)
 * ```
 *
 * Ni una consulta a la base de datos. Separarlo convierte cinco dependencias
 * pesadas en cinco dependencias de una clase que solo sabe de JWT.
 */
@Injectable()
export class TokenService {
  private readonly secreto: string;
  private readonly expiracion: string;

  constructor(configService: ConfigService) {
    const auth = configService.get<AuthConfig>('auth')!;

    // Llega ya validado desde `core/config`: en producción se exigen 32
    // caracteres como mínimo y no hay valor por defecto, así que si falta la
    // aplicación no ha llegado hasta aquí.
    this.secreto = auth.jwtSecret;
    this.expiracion = auth.jwtExpiresIn ?? '24h';
  }

  firmar(payload: JwtPayload): string {
    return jwt.sign(payload, this.secreto, {
      expiresIn: this.expiracion,
    } as jwt.SignOptions);
  }

  /**
   * Lanza `UnauthorizedException` si el token no es válido, en vez de devolver
   * null: así quien llama no puede olvidarse de comprobarlo.
   */
  verificar(token: string): JwtPayload {
    try {
      return jwt.verify(token, this.secreto) as JwtPayload;
    } catch {
      throw new UnauthorizedException('Token inválido');
    }
  }
}
