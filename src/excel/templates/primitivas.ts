import * as ExcelJS from 'exceljs';
import { bordesSutiles, estilos, PALETA } from './estilos';
import { aclararColor, alturaDeFila } from './formato';

/**
 * Los bloques con los que se dibuja la hoja: rótulo de sección, ficha de dato,
 * ficha con enlace, tabla y separador.
 *
 * Eran métodos privados que leían y escribían `this.currentRow`, así que el
 * cursor de la hoja estaba repartido entre veinte sitios y no se veía quién lo
 * movía. Aquí cada función **recibe la fila en la que empieza y devuelve en cuál
 * termina**, que es el mismo trato que ya usaba la hoja de detalles.
 *
 * De paso se queda fuera `addRichTextContent`: no la llamaba nadie.
 */
export function addModernSection(
  hoja: ExcelJS.Worksheet,
  fila: number,
  title: string,
  icon: string = '',
  color?: string,
): number {
  const styles = estilos();
  const palette = PALETA;
  const baseColor = color ?? palette.primary;
  const iconColor = aclararColor(baseColor, 18);

  // Icono y título de sección
  hoja.getCell(`A${fila}`).value = icon;
  hoja.getCell(`A${fila}`).style = {
    ...styles.iconStyle,
    fill: {
      type: 'pattern' as const,
      pattern: 'solid' as const,
      fgColor: { argb: iconColor },
    },
  };

  hoja.mergeCells(`B${fila}:D${fila}`);
  const sectionCell = hoja.getCell(`B${fila}`);
  sectionCell.value = title;
  sectionCell.style = {
    ...styles.sectionHeaderStyle,
    fill: {
      type: 'pattern' as const,
      pattern: 'solid' as const,
      fgColor: { argb: baseColor },
    },
  };

  hoja.getRow(fila).height = 32;
  fila++;

  return fila;
}

export function addInfoCard(
  hoja: ExcelJS.Worksheet,
  fila: number,
  icon: string,
  label: string,
  value: string,
  isHighlight: boolean = false,
): number {
  const styles = estilos();
  const palette = PALETA;

  // Columna de icono con fondo más suave
  hoja.getCell(`A${fila}`).value = '';
  hoja.getCell(`A${fila}`).style = {
    font: { name: 'Segoe UI', size: 12 },
    alignment: { horizontal: 'center' as const, vertical: 'middle' as const },
    fill: {
      type: 'pattern' as const,
      pattern: 'solid' as const,
      fgColor: { argb: 'E8F4FD' },
    },
    border: {
      top: { style: 'thin' as const, color: { argb: 'E9ECEF' } },
      left: { style: 'thin' as const, color: { argb: 'E9ECEF' } },
      bottom: { style: 'thin' as const, color: { argb: 'E9ECEF' } },
      right: { style: 'thin' as const, color: { argb: 'E9ECEF' } },
    },
  };

  // Label con mejor contraste
  hoja.getCell(`B${fila}`).value = label;
  hoja.getCell(`B${fila}`).style = {
    ...styles.fieldLabelStyle,
    fill: {
      type: 'pattern' as const,
      pattern: 'solid' as const,
      fgColor: { argb: 'F8F9FA' },
    },
  };

  // Valor con mejor presentación
  hoja.mergeCells(`C${fila}:D${fila}`);
  hoja.getCell(`C${fila}`).value = value || 'No especificado';
  hoja.getCell(`C${fila}`).style = isHighlight
    ? styles.highlightStyle
    : styles.fieldValueStyle;

  hoja.getRow(fila).height = Math.max(26, alturaDeFila(value));
  fila++;

  return fila;
}

export function addInfoCardWithLink(
  hoja: ExcelJS.Worksheet,
  fila: number,
  icon: string,
  label: string,
  text: string,
  hyperlink: string,
): number {
  const styles = estilos();
  const palette = PALETA;

  // Columna A con el mismo fondo que las demás celdas (sin el accent azul)
  hoja.getCell(`A${fila}`).value = '';
  hoja.getCell(`A${fila}`).style = {
    font: { name: 'Segoe UI', size: 12 },
    alignment: { horizontal: 'center' as const, vertical: 'middle' as const },
    fill: {
      type: 'pattern' as const,
      pattern: 'solid' as const,
      fgColor: { argb: 'E8F4FD' }, // Mismo color que otras celdas de icono
    },
    border: bordesSutiles(),
  };

  hoja.getCell(`B${fila}`).value = label;
  hoja.getCell(`B${fila}`).style = styles.fieldLabelStyle;

  hoja.mergeCells(`C${fila}:D${fila}`);
  const linkCell = hoja.getCell(`C${fila}`);

  // Mostrar la URL completa como texto con hipervínculo
  linkCell.value = {
    text: hyperlink, // Mostrar URL completa en lugar de "Ver paquete online"
    hyperlink: hyperlink,
  };
  linkCell.style = {
    ...styles.fieldValueStyle,
    font: {
      name: 'Segoe UI',
      size: 11,
      color: { argb: '0563C1' }, // Azul estándar de hipervínculo
      underline: true,
      bold: false,
    },
  };

  hoja.getRow(fila).height = Math.max(
    26,
    alturaDeFila(hyperlink), // Calcular altura basada en la URL completa
  );
  fila++;

  return fila;
}

export function addModernTable(
  hoja: ExcelJS.Worksheet,
  fila: number,
  headers: string[],
  data: any[][],
  hasAlternatingRows: boolean = true,
): number {
  const styles = estilos();

  // Headers con mejor altura
  headers.forEach((header, index) => {
    const colLetter = String.fromCharCode(65 + index);
    hoja.getCell(`${colLetter}${fila}`).value = header;
    hoja.getCell(`${colLetter}${fila}`).style = styles.tableHeaderStyle;
  });
  hoja.getRow(fila).height = 32;
  fila++;

  // Filas de datos con mejor spacing
  data.forEach((row, rowIndex) => {
    row.forEach((cell, colIndex) => {
      const colLetter = String.fromCharCode(65 + colIndex);
      hoja.getCell(`${colLetter}${fila}`).value = cell;

      if (hasAlternatingRows) {
        hoja.getCell(`${colLetter}${fila}`).style =
          rowIndex % 2 === 0
            ? styles.tableRowEvenStyle
            : styles.tableRowOddStyle;
      } else {
        hoja.getCell(`${colLetter}${fila}`).style = styles.tableRowOddStyle;
      }
    });
    hoja.getRow(fila).height = 28;
    fila++;
  });

  return fila;
}

export function addSectionSpacer(fila: number): number {
  return fila + 1;
}
