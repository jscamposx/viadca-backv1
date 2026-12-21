import { Module } from '@nestjs/common';
import { TokenService } from './token.service';
import { AuthGuard } from './guards/auth.guard';
import { AdminGuard } from './guards/admin.guard';
import { OptionalAuthGuard } from './guards/optional-auth.guard';

/**
 * Autenticación: firma y verificación de tokens, y los guards.
 *
 * Lo que un módulo necesita para proteger una ruta, y nada más. Antes había que
 * importar `UsuariosModule` para esto, lo que significaba arrastrar el
 * repositorio de usuarios y el servicio de correo a módulos que solo querían un
 * `@UseGuards(AdminGuard)`.
 *
 * No depende de `UsuariosModule`, y esa es justo la idea: la dependencia va en
 * el otro sentido, porque es `UsuariosService` quien necesita firmar tokens al
 * iniciar sesión.
 */
@Module({
  providers: [TokenService, AuthGuard, AdminGuard, OptionalAuthGuard],
  exports: [TokenService, AuthGuard, AdminGuard, OptionalAuthGuard],
})
export class AuthModule {}
