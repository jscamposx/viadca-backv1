import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsuariosController } from './usuarios.controller';
import { UsuariosService } from './usuarios.service';
import { Usuario } from '../entities/usuario.entity';
import { AuthModule } from '../auth/auth.module';
import { NotificacionesModule } from '../notificaciones/notificaciones.module';

/**
 * Ya no provee ni exporta los guards: vienen de `AuthModule`, y quien los
 * necesite importa ese. Tampoco exporta `EmailService`, que se mudó a
 * `NotificacionesModule`.
 *
 * El `Contacto` de `forFeature` también se fue: solo estaba aquí porque
 * `EmailService` consulta el correo de soporte.
 */
@Module({
  imports: [
    // UsuariosService firma tokens al iniciar sesión.
    AuthModule,
    NotificacionesModule,
    TypeOrmModule.forFeature([Usuario]),
  ],
  controllers: [UsuariosController],
  providers: [UsuariosService],
  exports: [UsuariosService],
})
export class UsuariosModule {}
