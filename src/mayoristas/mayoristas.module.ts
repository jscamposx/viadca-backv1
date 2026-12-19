import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Mayoristas } from '../entities/mayoristas.entity';
import { Paquete } from '../paquetes/entidades/paquete.entity';
import { AuthModule } from '../auth/auth.module';
import { MayoristasService } from './application/mayoristas.service';
import { MayoristaRepositoryPort } from './domain/mayorista.repository.port';
import { TypeormMayoristasRepository } from './infrastructure/typeorm-mayoristas.repository';
import { MayoristasController } from './presentation/mayoristas.controller';

/**
 * Segundo piloto de la Fase 3, con más chicha que `contacto`:
 *
 *   domain/         el generador de claves (función pura), el puerto y el error
 *                   de clave duplicada
 *   application/    los casos de uso; ya no heredan de `SoftDeleteService`
 *   infrastructure/ TypeORM, el SQL, la lista blanca de filtros y la traducción
 *                   del error del driver
 *   presentation/   el controlador HTTP y sus DTOs
 */
@Module({
  imports: [TypeOrmModule.forFeature([Mayoristas, Paquete]), AuthModule],
  controllers: [MayoristasController],
  providers: [
    MayoristasService,
    { provide: MayoristaRepositoryPort, useClass: TypeormMayoristasRepository },
  ],
})
export class MayoristasModule {}
