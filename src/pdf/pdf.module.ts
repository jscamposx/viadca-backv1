import { Module } from '@nestjs/common';
import { PdfService } from './pdf.service';

/**
 * Ya no registra `TypeOrmModule.forFeature([Paquete])`.
 *
 * Lo hacía porque `PdfService` inyectaba `Repository<Paquete>` para una única
 * consulta: un módulo de maquetación alcanzando los datos de otro módulo. Ahora
 * recibe el paquete ya cargado y este módulo no sabe nada de la base de datos.
 */
@Module({
  providers: [PdfService],
  exports: [PdfService],
})
export class PdfModule {}
