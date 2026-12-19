import { Module } from '@nestjs/common';
import { CleanupController } from './cleanup.controller';
import { AdminUsuariosController } from './controllers/admin-usuarios.controller';
import { AdminQueueController } from './controllers/admin-queue.controller';
import { CleanupModule } from '../common/cleanup.module';
import { AuthModule } from '../auth/auth.module';
// Admin sí necesita el servicio de usuarios: expone una API de administración
// SOBRE usuarios. Esta dependencia es legítima, a diferencia de la que tenían
// los otros cuatro módulos, que solo querían los guards.
import { UsuariosModule } from '../usuarios/usuarios.module';
import { QueueModule } from '../common/queue.module';

@Module({
  imports: [CleanupModule, AuthModule, UsuariosModule, QueueModule],
  controllers: [CleanupController, AdminUsuariosController, AdminQueueController],
})
export class AdminModule {}
