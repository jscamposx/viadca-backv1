import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import {
  ConcurrencyModule,
  LIMITADOR_EXPORTACIONES,
  LIMITADOR_IMAGENES,
  MAXIMO_EXPORTACIONES_SIMULTANEAS,
  MAXIMO_IMAGENES_SIMULTANEAS,
} from '../src/common/concurrency/concurrency.module';
import { Limitador } from '../src/common/concurrency/limitador';
import { ExcelService } from '../src/excel/excel.service';
import { ExcelDataFormatterService } from '../src/excel/services/excel-data-formatter.service';
import { PdfService } from '../src/pdf/pdf.service';
import { CloudinaryService } from '../src/infrastructure/storage/cloudinary.service';

/**
 * Comprueba el cableado de los limitadores, que es justo lo que el compilador
 * no ve: `@Inject('LIMITADOR_EXPORTACIONES')` es una cadena de texto, así que
 * una errata o un módulo sin registrar pasan el typecheck enteros y solo
 * revientan al arrancar. Arrancar la aplicación completa aquí no sirve —pide
 * MySQL—, pero resolver los tres consumidores sí, y es lo mismo que falla.
 */
/** Lo justo para mirar el campo privado y comprobar que es la misma instancia. */
interface PortaLimitador {
  limitador: Limitador;
}

describe('cableado de los limitadores', () => {
  async function resolver(providers: unknown[], extra: unknown[] = []) {
    const modulo = await Test.createTestingModule({
      imports: [ConcurrencyModule],
      providers: [...providers, ...extra] as never[],
    }).compile();

    return modulo;
  }

  it('el módulo entrega un Limitador por cada token, con su tope', async () => {
    const modulo = await resolver([]);

    const exportaciones = modulo.get<Limitador>(LIMITADOR_EXPORTACIONES);
    const imagenes = modulo.get<Limitador>(LIMITADOR_IMAGENES);

    expect(exportaciones).toBeInstanceOf(Limitador);
    expect(imagenes).toBeInstanceOf(Limitador);
    // Instancias distintas: un tope compartido entre exportaciones e imágenes
    // haría que una tanda de subidas dejara sin huecos a las descargas.
    expect(exportaciones).not.toBe(imagenes);

    await modulo.close();
  });

  it('los topes son los documentados', () => {
    expect(MAXIMO_EXPORTACIONES_SIMULTANEAS).toBe(2);
    expect(MAXIMO_IMAGENES_SIMULTANEAS).toBe(3);
  });

  it('ExcelService resuelve su limitador', async () => {
    const modulo = await resolver([
      ExcelService,
      { provide: ExcelDataFormatterService, useValue: {} },
      {
        provide: ConfigService,
        useValue: { get: () => ({ frontendUrl: 'x' }) },
      },
    ]);

    expect(modulo.get(ExcelService)).toBeInstanceOf(ExcelService);

    await modulo.close();
  });

  it('PdfService resuelve su limitador', async () => {
    const modulo = await resolver([PdfService]);

    expect(modulo.get(PdfService)).toBeInstanceOf(PdfService);

    await modulo.close();
  });

  it('CloudinaryService resuelve su limitador', async () => {
    const modulo = await resolver([CloudinaryService]);

    expect(modulo.get(CloudinaryService)).toBeInstanceOf(CloudinaryService);

    await modulo.close();
  });

  /**
   * Los tres comparten el mismo par de instancias. Esto es lo que hace que el
   * tope valga *entre* peticiones y no solo dentro de una: si cada servicio
   * creara el suyo, dos peticiones simultáneas tendrían dos topes de dos y el
   * número real sería cuatro.
   */
  it('exportaciones de Excel y de PDF comparten el mismo tope', async () => {
    const modulo = await resolver([
      ExcelService,
      PdfService,
      { provide: ExcelDataFormatterService, useValue: {} },
      {
        provide: ConfigService,
        useValue: { get: () => ({ frontendUrl: 'x' }) },
      },
    ]);

    const compartido = modulo.get<Limitador>(LIMITADOR_EXPORTACIONES);
    const enExcel = modulo.get<ExcelService, PortaLimitador>(
      ExcelService,
    ).limitador;
    const enPdf = modulo.get<PdfService, PortaLimitador>(PdfService).limitador;

    expect(enExcel).toBe(compartido);
    expect(enPdf).toBe(compartido);

    await modulo.close();
  });
});
