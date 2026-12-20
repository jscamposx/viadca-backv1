import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig } from '../core/config';
import { Paquete } from '../paquetes/entidades/paquete.entity';
import { PaqueteExcelTemplate } from './templates/paquete-excel.template';
import { ExcelDataFormatterService } from './services/excel-data-formatter.service';
import { Limitador } from '../common/concurrency/limitador';
import { LIMITADOR_EXPORTACIONES } from '../common/concurrency/concurrency.module';

@Injectable()
export class ExcelService {
  constructor(
    private readonly dataFormatter: ExcelDataFormatterService,
    private readonly configService: ConfigService,
    @Inject(LIMITADOR_EXPORTACIONES)
    private readonly limitador: Limitador,
  ) {}

  /**
   * El limitador envuelve solo la construcción del libro, no el formateo de
   * los datos ni la lectura de la configuración: esas dos son baratas y no
   * tiene sentido que ocupen un hueco mientras esperan.
   */
  async generatePaqueteExcel(
    paquete: Paquete,
    clienteName?: string,
  ): Promise<Buffer> {
    const formattedData = this.dataFormatter.formatPaqueteData(paquete);

    // La URL pública sale de la configuración; antes el dominio estaba escrito
    // a mano dentro de la plantilla, así que un despliegue de staging generaba
    // Excel que apuntaban a producción.
    const { frontendUrl } = this.configService.get<AppConfig>('app')!;

    const result = await this.limitador.ejecutar(() =>
      PaqueteExcelTemplate.createTemplate(
        paquete,
        formattedData,
        clienteName,
        frontendUrl,
      ),
    );

    if ('error' in result) {
      throw new Error(
        `Error generando Excel: ${result.error}. Detalles: ${result.errors.join(', ')}`,
      );
    }

    return result.buffer;
  }
}
