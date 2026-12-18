import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from './health.controller';

/**
 * `MailerPort` llega desde `InfrastructureModule`, que es global: este módulo
 * no necesita importar nada de infraestructura.
 */
@Module({
  imports: [TerminusModule],
  controllers: [HealthController],
})
export class HealthModule {}
