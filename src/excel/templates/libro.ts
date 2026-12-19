import * as ExcelJS from 'exceljs';
import { PALETA } from './estilos';

/**
 * El libro en sí: metadatos, creación de la hoja principal, formato
 * condicional y volcado a buffer.
 *
 * Es la capa que habla con ExcelJS y no sabe nada de paquetes. `createWorksheet`
 * **devuelve** la hoja en vez de asignarla a un campo, que es lo que permitió
 * que la plantilla dejara de ser la dueña del estado.
 *
 * De aquí se cayeron cuatro métodos que no llamaba nadie:
 * `addCustomDataValidation`, `addSimpleChart`, `generatePDF` y
 * `addAdvancedMetadata`.
 */
/**
 * Configura los metadatos del archivo Excel
 */
export function setupWorkbookMetadata(libro: ExcelJS.Workbook): void {
  libro.creator = 'Viadca Sistema';
  libro.lastModifiedBy = 'Viadca Sistema';
  libro.created = new Date();
  libro.modified = new Date();
  libro.company = 'Viadca';
  libro.category = 'Turismo';
}

/**
 * Crea la hoja principal del Excel con configuración de página
 */
export function createWorksheet(libro: ExcelJS.Workbook): ExcelJS.Worksheet {
  const hoja = libro.addWorksheet('Información del Paquete', {
    pageSetup: {
      paperSize: 9, // Tamaño carta
      orientation: 'portrait', // Vertical
      margins: {
        left: 0.4,
        right: 0.4,
        top: 0.6,
        bottom: 0.6,
        header: 0.3,
        footer: 0.3,
      },
      printArea: 'A1:D120',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  // Configuración de columnas (anchos en caracteres)
  hoja.columns = [
    { key: 'icon', width: 7 }, // Columna A - Iconos
    { key: 'campo', width: 28 }, // Columna B - Etiquetas
    { key: 'valor', width: 62 }, // Columna C - Valores
    { key: 'extra', width: 20 }, // Columna D - Extra
  ];

  return hoja;
}

export async function generateBuffer(
  libro: ExcelJS.Workbook,
  hoja: ExcelJS.Worksheet,
  fila: number,
): Promise<Buffer> {
  hoja.views = [
    {
      state: 'normal',
      showGridLines: false,
      showRowColHeaders: false,
      zoomScale: 100,
      rightToLeft: false,
    },
  ];

  // Protección deshabilitada para permitir edición completa del Excel
  // Los usuarios pueden modificar cualquier celda según necesiten

  hoja.pageSetup.margins = {
    left: 0.3,
    right: 0.3,
    top: 0.5,
    bottom: 0.5,
    header: 0.2,
    footer: 0.2,
  };

  hoja.pageSetup.printArea = `A1:D${fila + 5}`;
  hoja.pageSetup.scale = 85;

  // Forzar recálculo al abrir y mejorar compatibilidad
  libro.calcProperties.fullCalcOnLoad = true;

  const buffer = await libro.xlsx.writeBuffer({
    useStyles: true,
    useSharedStrings: true,
  } as ExcelJS.stream.xlsx.WorkbookWriterOptions);
  return Buffer.from(buffer as ArrayBuffer);
}

export function addConditionalFormatting(hoja: ExcelJS.Worksheet): void {
  const palette = PALETA;

  hoja.addConditionalFormatting({
    ref: 'C:C',
    rules: [
      {
        type: 'cellIs',
        operator: 'greaterThan',
        formulae: [1000],
        priority: 1,
        style: {
          fill: {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: palette.subtle },
          },
          font: { bold: true, color: { argb: '000000' } },
        },
      },
    ],
  });

  hoja.addConditionalFormatting({
    ref: 'C:C',
    rules: [
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'ACTIVO',
        priority: 2,
        style: {
          fill: {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: palette.accent },
          },
          font: { bold: true, color: { argb: '000000' } },
        },
      },
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'INACTIVO',
        priority: 3,
        style: {
          fill: {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: palette.subtle },
          },
          font: { bold: true, color: { argb: '000000' } },
        },
      },
    ],
  });
}
