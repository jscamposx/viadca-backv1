import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CleanupService } from './services/cleanup.service';
import { Paquete } from '../paquetes/entidades/paquete.entity';
import { Usuario } from '../entities/usuario.entity';
import { Mayoristas } from '../entities/mayoristas.entity';
import { Imagen } from '../entities/imagen.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Paquete, Usuario, Mayoristas, Imagen]),
  ],
  providers: [CleanupService],
  exports: [CleanupService],
})
export class CleanupModule {}
