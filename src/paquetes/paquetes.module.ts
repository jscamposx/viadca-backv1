import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Paquete } from './entidades/paquete.entity';
import {
  PaquetesController,
  PaquetesPublicController,
} from './paquetes.controller';
import { PaquetesService } from './paquetes.service';
import { ImagenesPaqueteService } from './application/imagenes-paquete.service';
import { PaquetesNotificacionService } from './paquetes-notificacion.service';
import { Destino } from '../entities/destino.entity';
import { Imagen } from '../entities/imagen.entity';
import { Itinerario } from '../entities/itinerario.entity';
import { Mayoristas } from '../entities/mayoristas.entity';
import { Hotel } from '../entities/hotel.entity';
import { Usuario } from '../entities/usuario.entity';
import { ExcelModule } from '../excel/excel.module';
import { PdfModule } from '../pdf/pdf.module';
import { AuthModule } from '../auth/auth.module';
import { NotificacionesModule } from '../notificaciones/notificaciones.module';
import { PaquetePartesPort } from './domain/paquete-partes.port';
import { ReferenciasExternasPort } from './domain/referencias-externas.port';
import { TypeormPaquetePartesRepository } from './infrastructure/typeorm-paquete-partes.repository';
import { TypeormReferenciasExternasRepository } from './infrastructure/typeorm-referencias-externas.repository';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Paquete,
      Destino,
      Imagen,
      Itinerario,
      Mayoristas,
      Hotel,
      Usuario,
    ]),
    ExcelModule,
    PdfModule,
    AuthModule,
    NotificacionesModule,
  ],
  controllers: [PaquetesController, PaquetesPublicController],
  providers: [
    PaquetesService,
    ImagenesPaqueteService,
    PaquetesNotificacionService,
    // `forFeature` sigue registrando las seis entidades porque son los
    // repositorios que usan estas dos implementaciones. La diferencia es que
    // ahora los conocen ellas y no los casos de uso.
    { provide: PaquetePartesPort, useClass: TypeormPaquetePartesRepository },
    {
      provide: ReferenciasExternasPort,
      useClass: TypeormReferenciasExternasRepository,
    },
  ],
})
export class PaquetesModule {}
