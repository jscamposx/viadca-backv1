import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Contacto } from '../entities/contacto.entity';
import { EmailService } from './email.service';

/**
 * Correos que la aplicación envía: verificación, restablecer contraseña,
 * bienvenida y avisos de acceso a paquetes.
 *
 * Existe porque `EmailService` lo exportaba `UsuariosModule`, de modo que
 * `PaquetesModule` tenía que importar el módulo de usuarios entero solo para
 * poder avisar de un paquete privado. Notificar no es cosa de usuarios.
 *
 * Depende de `Contacto` porque las plantillas incluyen el correo de soporte que
 * está en esa tabla. Esa consulta debería salir de aquí hacia un puerto cuando
 * se parta `EmailService` en la Fase 4.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Contacto])],
  providers: [EmailService],
  exports: [EmailService],
})
export class NotificacionesModule {}
