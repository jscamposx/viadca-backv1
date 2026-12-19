import * as ExcelJS from 'exceljs';

/**
 * Estilos y bordes de la plantilla de Excel.
 *
 * Eran cuatro métodos privados de `PaqueteExcelTemplate` que juntos sumaban 316
 * de sus 1.767 líneas, y no hacían nada: solo devolvían objetos literales. Que
 * estuvieran dentro de la clase significaba que para leer qué color usa una
 * cabecera había que navegar un archivo de casi dos mil líneas, y que cualquier
 * ajuste de diseño tocaba el mismo archivo que la lógica de construcción.
 *
 * Son datos, y ahora están donde se ven de una pasada.
 */

export const PALETA = {
  // Colores principales de la marca
  primary: '0F3D73', // Azul corporativo oscuro - Headers principales
  secondary: '145A9C', // Azul medio - Headers secundarios
  accent: 'E8F1FD', // Azul muy claro - Fondos suaves

  // Colores de texto
  textDark: '1C2E4A', // Texto principal oscuro
  textMuted: '3D5878', // Texto secundario/subtítulos

  // Colores de estados
  success: '28A745', // Verde - Precios y destacados positivos
  warning: 'FFC107', // Amarillo - Alertas
  gold: 'FFD700', // Dorado - Elementos premium

  // Colores base
  white: 'FFFFFF', // Blanco - Fondos limpios
  subtle: 'F5F8FE', // Casi blanco azulado - Fondos alternos
  border: 'D5E1F2', // Bordes sutiles
};

export function estilos() {
  const palette = PALETA;

  return {
    brandHeaderStyle: {
      font: {
        name: 'Segoe UI',
        size: 24,
        bold: true,
        color: { argb: palette.primary }, // Texto azul en lugar de blanco
      },
      fill: {
        type: 'pattern' as const,
        pattern: 'solid' as const,
        fgColor: { argb: palette.white }, // Fondo blanco en lugar de azul
      },
      alignment: {
        horizontal: 'center' as const,
        vertical: 'middle' as const,
      },
      border: {
        bottom: { style: 'thick' as const, color: { argb: palette.primary } }, // Borde azul
        top: { style: 'thin' as const, color: { argb: palette.border } },
        left: { style: 'thin' as const, color: { argb: palette.border } },
        right: { style: 'thin' as const, color: { argb: palette.border } },
      },
    },

    packageTitleStyle: {
      font: {
        name: 'Segoe UI',
        size: 20,
        bold: true,
        color: { argb: palette.textDark },
      },
      fill: {
        type: 'pattern' as const,
        pattern: 'solid' as const,
        fgColor: { argb: palette.accent },
      },
      alignment: {
        horizontal: 'center' as const,
        vertical: 'middle' as const,
      },
      // Sin bordes
    },

    sectionHeaderStyle: {
      font: {
        name: 'Segoe UI',
        size: 14,
        bold: true,
        color: { argb: palette.white },
      },
      fill: {
        type: 'pattern' as const,
        pattern: 'solid' as const,
        fgColor: { argb: palette.secondary },
      },
      alignment: {
        horizontal: 'left' as const,
        vertical: 'middle' as const,
        indent: 2,
      },
      border: this.getModernBorders(),
    },

    iconStyle: {
      font: {
        name: 'Segoe UI Emoji',
        size: 16,
        bold: true,
      },
      fill: {
        type: 'pattern' as const,
        pattern: 'solid' as const,
        fgColor: { argb: this.lightenColor(palette.secondary, 20) },
      },
      alignment: {
        horizontal: 'center' as const,
        vertical: 'middle' as const,
      },
      border: this.getModernBorders(),
    },

    fieldLabelStyle: {
      font: {
        name: 'Segoe UI',
        size: 11,
        bold: true,
        color: { argb: palette.textDark },
      },
      fill: {
        type: 'pattern' as const,
        pattern: 'solid' as const,
        fgColor: { argb: palette.accent },
      },
      alignment: {
        horizontal: 'left' as const,
        vertical: 'middle' as const,
        indent: 1,
      },
      border: this.getSubtleBorders(),
    },

    fieldValueStyle: {
      font: {
        name: 'Segoe UI',
        size: 11,
        color: { argb: palette.textDark },
        bold: false,
      },
      fill: {
        type: 'pattern' as const,
        pattern: 'solid' as const,
        fgColor: { argb: palette.white },
      },
      alignment: {
        horizontal: 'left' as const,
        vertical: 'top' as const,
        wrapText: true,
        indent: 1,
      },
      border: this.getSubtleBorders(),
    },

    longTextStyle: {
      font: {
        name: 'Segoe UI',
        size: 10,
        color: { argb: palette.textDark },
        bold: false,
      },
      fill: {
        type: 'pattern' as const,
        pattern: 'solid' as const,
        fgColor: { argb: palette.subtle },
      },
      alignment: {
        horizontal: 'justify' as const,
        vertical: 'top' as const,
        wrapText: true,
        indent: 1,
      },
      border: this.getSubtleBorders(),
    },

    highlightStyle: {
      font: {
        name: 'Segoe UI',
        size: 11,
        bold: false,
        color: { argb: palette.textDark },
      },
      fill: {
        type: 'pattern' as const,
        pattern: 'solid' as const,
        fgColor: { argb: palette.white },
      },
      alignment: {
        horizontal: 'left' as const,
        vertical: 'top' as const,
        wrapText: true,
        indent: 1,
      },
      border: this.getSubtleBorders(),
    },

    tableHeaderStyle: {
      font: {
        name: 'Segoe UI',
        size: 11,
        bold: true,
        color: { argb: palette.primary }, // Texto azul oscuro para contraste
      },
      fill: {
        type: 'pattern' as const,
        pattern: 'solid' as const,
        fgColor: { argb: palette.accent }, // Azul claro como fondo
      },
      alignment: {
        horizontal: 'center' as const,
        vertical: 'middle' as const,
      },
      // Sin bordes
    },

    tableRowEvenStyle: {
      font: {
        name: 'Segoe UI',
        size: 10,
        color: { argb: palette.textDark },
        bold: false,
      },
      fill: {
        type: 'pattern' as const,
        pattern: 'solid' as const,
        fgColor: { argb: 'F8F9FA' },
      },
      alignment: {
        horizontal: 'left' as const,
        vertical: 'middle' as const,
        indent: 1,
      },
      border: {
        top: { style: 'thin' as const, color: { argb: 'E9ECEF' } },
        left: { style: 'thin' as const, color: { argb: 'E9ECEF' } },
        bottom: { style: 'thin' as const, color: { argb: 'E9ECEF' } },
        right: { style: 'thin' as const, color: { argb: 'E9ECEF' } },
      },
    },

    tableRowOddStyle: {
      font: {
        name: 'Segoe UI',
        size: 10,
        color: { argb: palette.textDark },
        bold: false,
      },
      fill: {
        type: 'pattern' as const,
        pattern: 'solid' as const,
        fgColor: { argb: palette.white },
      },
      alignment: {
        horizontal: 'left' as const,
        vertical: 'middle' as const,
        indent: 1,
      },
      border: {
        top: { style: 'thin' as const, color: { argb: 'E9ECEF' } },
        left: { style: 'thin' as const, color: { argb: 'E9ECEF' } },
        bottom: { style: 'thin' as const, color: { argb: 'E9ECEF' } },
        right: { style: 'thin' as const, color: { argb: 'E9ECEF' } },
      },
    },

    badgeSuccessStyle: {
      font: {
        name: 'Segoe UI',
        size: 10,
        bold: true,
        color: { argb: palette.white },
      },
      fill: {
        type: 'pattern' as const,
        pattern: 'solid' as const,
        fgColor: { argb: palette.secondary },
      },
      alignment: {
        horizontal: 'center' as const,
        vertical: 'middle' as const,
      },
      border: this.getRoundedBorders(),
    },

    badgeWarningStyle: {
      font: {
        name: 'Segoe UI',
        size: 10,
        bold: true,
        color: { argb: palette.white },
      },
      fill: {
        type: 'pattern' as const,
        pattern: 'solid' as const,
        fgColor: { argb: this.lightenColor(palette.secondary, 15) },
      },
      alignment: {
        horizontal: 'center' as const,
        vertical: 'middle' as const,
      },
      border: this.getRoundedBorders(),
    },

    timestampStyle: {
      font: {
        name: 'Segoe UI',
        size: 9,
        italic: true,
        color: { argb: palette.secondary },
      },
      alignment: {
        horizontal: 'center' as const,
        vertical: 'middle' as const,
      },
    },
  };
}

export function bordesModernos() {
  const palette = PALETA;
  return {
    top: { style: 'medium' as const, color: { argb: palette.border } },
    left: { style: 'medium' as const, color: { argb: palette.border } },
    bottom: { style: 'medium' as const, color: { argb: palette.border } },
    right: { style: 'medium' as const, color: { argb: palette.border } },
  };
}

export function bordesSutiles() {
  const palette = PALETA;
  return {
    top: { style: 'thin' as const, color: { argb: palette.border } },
    left: { style: 'thin' as const, color: { argb: palette.border } },
    bottom: { style: 'thin' as const, color: { argb: palette.border } },
    right: { style: 'thin' as const, color: { argb: palette.border } },
  };
}

export function bordesRedondeados() {
  const palette = PALETA;
  return {
    top: { style: 'thick' as const, color: { argb: palette.white } },
    left: { style: 'thick' as const, color: { argb: palette.white } },
    bottom: { style: 'thick' as const, color: { argb: palette.white } },
    right: { style: 'thick' as const, color: { argb: palette.white } },
  };
}
