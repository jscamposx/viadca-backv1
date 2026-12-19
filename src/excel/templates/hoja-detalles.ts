import * as ExcelJS from 'exceljs';
import { Paquete } from '../../paquetes/entidades/paquete.entity';
import { PALETA } from './estilos';
import { DEFAULT_CONTACT as CONTACTO } from './marca';

/**
 * La segunda hoja del libro: «Detalles del Paquete».
 *
 * 343 líneas que salen enteras de la plantilla porque no compartían nada con
 * ella: `createDetailsWorksheet` solo usaba `this.workbook`, y sus dos ayudantes
 * ya recibían la hoja y la fila por parámetro. Era una hoja aparte en todo menos
 * en dónde vivía el código.
 *
 * Al pasar a funciones del módulo se nota lo que antes quedaba tapado: aquí no
 * hay estado: cada función recibe la fila en la que empieza y devuelve en cuál
 * termina.
 */
export function crearHojaDeDetalles(
  workbook: ExcelJS.Workbook,
  paquete: Paquete,
  clienteName?: string,
): void {
  const palette = PALETA;
  const detailsWorksheet = workbook.addWorksheet('Detalles del Paquete', {
    pageSetup: {
      paperSize: 9,
      orientation: 'portrait',
      margins: {
        left: 0.4,
        right: 0.4,
        top: 0.6,
        bottom: 0.6,
        header: 0.3,
        footer: 0.3,
      },
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  detailsWorksheet.columns = [{ key: 'content', width: 100 }];
  let currentDetailRow = 1;

  // Header más limpio
  detailsWorksheet.mergeCells(`A${currentDetailRow}:A${currentDetailRow}`);
  const headerCell = detailsWorksheet.getCell(`A${currentDetailRow}`);
  headerCell.value = `VIADCA - DETALLES DEL PAQUETE`;
  headerCell.style = {
    font: {
      name: 'Segoe UI',
      size: 16,
      bold: true,
      color: { argb: palette.primary },
    },
    fill: {
      type: 'pattern' as const,
      pattern: 'solid' as const,
      fgColor: { argb: 'F8F9FA' },
    },
    alignment: {
      horizontal: 'center' as const,
      vertical: 'middle' as const,
    },
    border: {
      bottom: { style: 'medium' as const, color: { argb: palette.primary } },
    },
  };
  detailsWorksheet.getRow(currentDetailRow).height = 35;
  currentDetailRow += 2;

  if (clienteName) {
    detailsWorksheet.getCell(`A${currentDetailRow}`).value =
      `Cliente: ${clienteName}`;
    detailsWorksheet.getCell(`A${currentDetailRow}`).style = {
      font: {
        name: 'Segoe UI',
        size: 11,
        bold: true,
        color: { argb: palette.textDark },
      },
      fill: {
        type: 'pattern' as const,
        pattern: 'solid' as const,
        fgColor: { argb: 'E8F4FD' },
      },
      alignment: {
        horizontal: 'left' as const,
        vertical: 'middle' as const,
        indent: 1,
      },
    };
    detailsWorksheet.getRow(currentDetailRow).height = 22;
    currentDetailRow += 2;
  }

  detailsWorksheet.getCell(`A${currentDetailRow}`).value =
    `Paquete: ${paquete.titulo}`;
  detailsWorksheet.getCell(`A${currentDetailRow}`).style = {
    font: {
      name: 'Segoe UI',
      size: 13,
      bold: true,
      color: { argb: palette.primary },
    },
    alignment: {
      horizontal: 'left' as const,
      vertical: 'middle' as const,
      indent: 1,
    },
  };
  detailsWorksheet.getRow(currentDetailRow).height = 28;
  currentDetailRow += 3;

  if (paquete.incluye) {
    currentDetailRow = addDetailSection(
      detailsWorksheet,
      currentDetailRow,
      'QUÉ INCLUYE',
      paquete.incluye,
    );
  }

  if (paquete.no_incluye) {
    currentDetailRow = addDetailSection(
      detailsWorksheet,
      currentDetailRow,
      'QUÉ NO INCLUYE',
      paquete.no_incluye,
    );
  }

  if (paquete.requisitos) {
    currentDetailRow = addDetailSection(
      detailsWorksheet,
      currentDetailRow,
      'REQUISITOS',
      paquete.requisitos,
    );
  }

  if (paquete.notas) {
    currentDetailRow = addDetailSection(
      detailsWorksheet,
      currentDetailRow,
      'NOTAS IMPORTANTES',
      paquete.notas,
    );
  }

  if (paquete.itinerarios && paquete.itinerarios.length > 0) {
    currentDetailRow = addItinerarySection(
      detailsWorksheet,
      currentDetailRow,
      paquete.itinerarios,
    );
  }

  // Footer mejorado
  currentDetailRow += 2;
  detailsWorksheet.getCell(`A${currentDetailRow}`).value =
    `📞 ${CONTACTO.phone}  •  ✉️ ${CONTACTO.email}  •  🌐 ${CONTACTO.website}`;
  detailsWorksheet.getCell(`A${currentDetailRow}`).style = {
    font: {
      name: 'Segoe UI',
      size: 9,
      color: { argb: palette.textDark },
    },
    alignment: { horizontal: 'center' as const, vertical: 'middle' as const },
  };
  detailsWorksheet.getRow(currentDetailRow).height = 20;
  currentDetailRow += 1;

  detailsWorksheet.getCell(`A${currentDetailRow}`).value =
    '© 2025 Viadca - Expertos en crear experiencias inolvidables';
  detailsWorksheet.getCell(`A${currentDetailRow}`).style = {
    font: {
      name: 'Segoe UI',
      size: 9,
      italic: true,
      color: { argb: palette.textMuted },
    },
    alignment: { horizontal: 'center' as const, vertical: 'middle' as const },
  };
}

function addDetailSection(
  worksheet: ExcelJS.Worksheet,
  startRow: number,
  title: string,
  content: string,
  color?: string,
): number {
  let currentRow = startRow;
  const palette = PALETA;

  // Título de sección más limpio
  worksheet.getCell(`A${currentRow}`).value = title;
  worksheet.getCell(`A${currentRow}`).style = {
    font: {
      name: 'Segoe UI',
      size: 12,
      bold: true,
      color: { argb: palette.white },
    },
    fill: {
      type: 'pattern' as const,
      pattern: 'solid' as const,
      fgColor: { argb: palette.primary },
    },
    alignment: {
      horizontal: 'left' as const,
      vertical: 'middle' as const,
      indent: 1,
    },
  };
  worksheet.getRow(currentRow).height = 28;
  currentRow++;

  // Contenido con fondo blanco y bordes sutiles
  worksheet.getCell(`A${currentRow}`).value = content;
  worksheet.getCell(`A${currentRow}`).style = {
    font: {
      name: 'Segoe UI',
      size: 11,
      color: { argb: palette.textDark },
    },
    alignment: {
      horizontal: 'justify' as const,
      vertical: 'top' as const,
      wrapText: true,
      indent: 1,
    },
    border: {
      top: { style: 'thin' as const, color: { argb: 'DEE2E6' } },
      left: { style: 'thin' as const, color: { argb: 'DEE2E6' } },
      bottom: { style: 'thin' as const, color: { argb: 'DEE2E6' } },
      right: { style: 'thin' as const, color: { argb: 'DEE2E6' } },
    },
    fill: {
      type: 'pattern' as const,
      pattern: 'solid' as const,
      fgColor: { argb: palette.white },
    },
  };

  // Cálculo mejorado de altura con margen superior
  // Formula: caracteres / 75 (más generoso) * 18 pixeles por línea
  // Altura mínima: 35px (con margen), Altura máxima: 400px
  const rowHeight = Math.max(
    35, // Altura mínima aumentada para dar margen
    Math.min(Math.ceil(content.length / 75) * 18, 400), // Más generoso y mayor límite
  );
  worksheet.getRow(currentRow).height = rowHeight;
  currentRow += 3;

  return currentRow;
}

function addItinerarySection(
  worksheet: ExcelJS.Worksheet,
  startRow: number,
  itinerarios: any[],
): number {
  let currentRow = startRow;
  const palette = PALETA;

  // Título de sección
  worksheet.getCell(`A${currentRow}`).value = 'ITINERARIO DETALLADO';
  worksheet.getCell(`A${currentRow}`).style = {
    font: {
      name: 'Segoe UI',
      size: 12,
      bold: true,
      color: { argb: palette.white },
    },
    fill: {
      type: 'pattern' as const,
      pattern: 'solid' as const,
      fgColor: { argb: palette.primary },
    },
    alignment: {
      horizontal: 'left' as const,
      vertical: 'middle' as const,
      indent: 1,
    },
  };
  worksheet.getRow(currentRow).height = 28;
  currentRow++;

  // Itinerarios con diseño limpio
  itinerarios
    .sort((a, b) => a.dia_numero - b.dia_numero)
    .forEach((itinerario, index) => {
      // Día del itinerario
      const dayCell = worksheet.getCell(`A${currentRow}`);
      dayCell.value = `Día ${itinerario.dia_numero}`;
      dayCell.style = {
        font: {
          name: 'Segoe UI',
          size: 11,
          bold: true,
          color: { argb: palette.primary },
        },
        fill: {
          type: 'pattern' as const,
          pattern: 'solid' as const,
          fgColor: { argb: 'E8F4FD' },
        },
        alignment: {
          horizontal: 'left' as const,
          vertical: 'middle' as const,
          indent: 1,
        },
        border: {
          top: { style: 'thin' as const, color: { argb: 'DEE2E6' } },
          left: { style: 'thin' as const, color: { argb: 'DEE2E6' } },
          right: { style: 'thin' as const, color: { argb: 'DEE2E6' } },
        },
      };
      worksheet.getRow(currentRow).height = 24;
      currentRow++;

      // Descripción del día
      const detailCell = worksheet.getCell(`A${currentRow}`);
      detailCell.value = itinerario.descripcion;
      detailCell.style = {
        font: {
          name: 'Segoe UI',
          size: 10,
          color: { argb: palette.textDark },
        },
        alignment: {
          horizontal: 'justify' as const,
          vertical: 'top' as const,
          wrapText: true,
          indent: 2,
        },
        fill: {
          type: 'pattern' as const,
          pattern: 'solid' as const,
          fgColor: { argb: palette.white },
        },
        border: {
          left: { style: 'thin' as const, color: { argb: 'DEE2E6' } },
          bottom: { style: 'thin' as const, color: { argb: 'DEE2E6' } },
          right: { style: 'thin' as const, color: { argb: 'DEE2E6' } },
        },
      };

      // Cálculo mejorado de altura: más generoso para textos largos
      // Formula: caracteres / 80 (más generoso) * 18 pixeles por línea
      // Altura mínima: 30px, Altura máxima: 300px
      const rowHeight = Math.max(
        30,
        Math.min(Math.ceil(itinerario.descripcion.length / 80) * 18, 300),
      );
      worksheet.getRow(currentRow).height = rowHeight;
      currentRow += 2;
    });

  return currentRow;
}
