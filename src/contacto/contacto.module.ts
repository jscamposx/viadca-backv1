import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Contacto } from '../entities/contacto.entity';
import { AuthModule } from '../auth/auth.module';
import { ContactoService } from './application/contacto.service';
import { ContactoRepositoryPort } from './domain/datos-contacto';
import { TypeormContactoRepository } from './infrastructure/typeorm-contacto.repository';
import { ContactoController } from './presentation/contacto.controller';

/**
 * Módulo piloto de la Fase 3: el primero con las cuatro capas.
 *
 *   domain/         el concepto y el puerto del repositorio
 *   application/    los casos de uso
 *   infrastructure/ TypeORM, y el único sitio con nombres de columna
 *   presentation/   el controlador HTTP y sus DTOs
 *
 * El enlace puerto→implementación se declara aquí, igual que en
 * `InfrastructureModule`: el módulo es el punto de composición y lo demás pide
 * el puerto.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Contacto]), AuthModule],
  controllers: [ContactoController],
  providers: [
    ContactoService,
    { provide: ContactoRepositoryPort, useClass: TypeormContactoRepository },
  ],
  exports: [ContactoService],
})
export class ContactoModule {}
