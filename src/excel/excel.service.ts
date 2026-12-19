import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig } from '../core/config';
import { Paquete } from '../paquetes/entidades/paquete.entity';
import { PaqueteExcelTemplate } from './templates/paquete-excel.template';
import { ExcelDataFormatterService } from './services/excel-data-formatter.service';

@Injectable()
export class ExcelService {
  constructor(
    private readonly dataFormatter: ExcelDataFormatterService,
    private readonly configService: ConfigService,
  ) {}

  async generatePaqueteExcel(
    paquete: Paquete,
    clienteName?: string,
  ): Promise<Buffer> {
    const formattedData = this.dataFormatter.formatPaqueteData(paquete);

    // La URL pública sale de la configuración; antes el dominio estaba escrito
    // a mano dentro de la plantilla, así que un despliegue de staging generaba
    // Excel que apuntaban a producción.
    const { frontendUrl } = this.configService.get<AppConfig>('app')!;

    const result = await PaqueteExcelTemplate.createTemplate(
      paquete,
      formattedData,
      clienteName,
      frontendUrl,
    );

    if ('error' in result) {
      throw new Error(
        `Error generando Excel: ${result.error}. Detalles: ${result.errors.join(', ')}`,
      );
    }

    return result.buffer;
  }
}
