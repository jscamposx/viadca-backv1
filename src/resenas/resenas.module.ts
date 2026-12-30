import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { ResenasService } from './application/resenas.service';
import { SincronizarResenasService } from './application/sincronizar-resenas.service';
import { ResenasGooglePort, ResenasRepositoryPort } from './domain/resena';
import { GoogleLugar } from './entidades/google-lugar.entity';
import { GoogleResena } from './entidades/google-resena.entity';
import { GooglePlacesClient } from './infrastructure/google-places.client';
import { TypeormResenasRepository } from './infrastructure/typeorm-resenas.repository';
import {
  ResenasAdminController,
  ResenasController,
} from './presentation/resenas.controller';

/**
 * Reseñas de Google, con las cuatro capas de los pilotos de la Fase 3 (ver
 * `contacto` y `mayoristas`). Aquí se enlazan los dos puertos: la base de datos
 * y Google. Cambiar de proveedor de reseñas es cambiar el segundo.
 */
@Module({
  imports: [TypeOrmModule.forFeature([GoogleResena, GoogleLugar]), AuthModule],
  controllers: [ResenasController, ResenasAdminController],
  providers: [
    ResenasService,
    SincronizarResenasService,
    { provide: ResenasRepositoryPort, useClass: TypeormResenasRepository },
    { provide: ResenasGooglePort, useClass: GooglePlacesClient },
  ],
})
export class ResenasModule {}
