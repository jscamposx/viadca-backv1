import * as ExcelJS from 'exceljs';
import * as fs from 'fs';
import * as path from 'path';
import { Logger } from '@nestjs/common';
import { Paquete } from '../../paquetes/entidades/paquete.entity';
import { estilos, PALETA } from './estilos';
import {
  formatearPrecio,
} from './formato';
import { DEFAULT_CONTACT as CONTACTO, LOGO_CONFIG } from './marca';

const logger = new Logger('ExcelMarcaYPie');

/**
 * Lo que envuelve al contenido: cabecera con logo, título, resumen de
 * cotización y pie.
 *
 * Son las cuatro piezas que se dibujan siempre igual, pase lo que pase con el
 * paquete, y ninguna llamaba a las demás ni a las primitivas: solo movían el
 * cursor. Mismo trato que el resto del módulo: reciben la fila y devuelven la
 * siguiente.
 */
/**
 * HEADER CON LOGO CENTRADO
 *
 * Esta función genera el header del Excel con el logo de Viadca centrado
 *
 * PARA AJUSTAR EL LOGO:
 * 1. Posición horizontal: Modifica LOGO_CONFIG.positionCol
 *    - Valores menores = más a la izquierda
 *    - Valores mayores = más a la derecha
 *    - Ejemplo: 1.3 está entre las columnas B y C
 *
 * 2. Tamaño: Modifica LOGO_CONFIG.width y LOGO_CONFIG.height
 *    - width: ancho en pixels (ejemplo: 180)
 *    - height: alto en pixels (ejemplo: 55)
 *
 * 3. Altura del header: Modifica las siguientes líneas:
 *    - hoja.getRow(fila).height = 60; (altura fila 1)
 *    - hoja.getRow(fila + 1).height = 10; (altura fila 2)
 */
export function addBrandHeader(
  libro: ExcelJS.Workbook,
  hoja: ExcelJS.Worksheet,
  fila: number,
): number {
  const styles = estilos();
  const logoConfig = LOGO_CONFIG;

  // Crear celda mergeada para el header (combina A1:D2)
  hoja.mergeCells(`A${fila}:D${fila + 1}`);
  const brandCell = hoja.getCell(`A${fila}`);

  // Configurar celda sin texto, solo como contenedor del logo
  brandCell.value = '';
  brandCell.style = {
    fill: {
      type: 'pattern' as const,
      pattern: 'solid' as const,
      fgColor: { argb: PALETA.white },
    },
    alignment: {
      horizontal: 'center' as const,
      vertical: 'middle' as const,
    },
  };

  // Configurar altura de las filas del header
  hoja.getRow(fila).height = 60; // Fila principal
  hoja.getRow(fila + 1).height = 10; // Fila secundaria

  // Intentar cargar y agregar el logo PNG
  try {
    const logoPath = path.join(__dirname, '../../assets/imagenes/logo.png');

    if (fs.existsSync(logoPath)) {
      const imageBuffer = fs.readFileSync(logoPath);
      const imageId = libro.addImage({
        buffer: imageBuffer as any,
        extension: 'png',
      });

      // Insertar logo con posición y dimensiones desde LOGO_CONFIG
      hoja.addImage(imageId, {
        tl: {
          col: logoConfig.positionCol, // Posición horizontal
          row: fila + logoConfig.positionRow, // Posición vertical
        },
        ext: {
          width: logoConfig.width, // Ancho del logo
          height: logoConfig.height, // Alto del logo
        },
      } as any);
    }
  } catch (error: any) {
    logger.warn(`No se pudo cargar el logo para el Excel: ${error.message}`);
  }

  fila += 3;

  // Información de contacto profesional
  hoja.mergeCells(`A${fila}:D${fila}`);
  const contactCell = hoja.getCell(`A${fila}`);
  contactCell.value = `📞 ${CONTACTO.phone}  •  ✉️ ${CONTACTO.email}  •  🌐 ${CONTACTO.website}`;
  contactCell.style = {
    font: { name: 'Segoe UI', size: 10, color: { argb: PALETA.primary } },
    alignment: { vertical: 'middle', horizontal: 'center' },
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'F8F9FA' } },
  };
  hoja.getRow(fila).height = 22;
  fila += 2;

  // Timestamp de generación
  hoja.mergeCells(`A${fila}:D${fila}`);
  const timestampCell = hoja.getCell(`A${fila}`);
  const now = new Date();
  timestampCell.value = `Cotización generada: ${now.toLocaleDateString(
    'es-ES',
    {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    },
  )} a las ${now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`;
  timestampCell.style = styles.timestampStyle;
  hoja.getRow(fila).height = 20;
  fila += 2;

  return fila;
}

export function addPackageTitle(
  hoja: ExcelJS.Worksheet,
  fila: number,
  packageName: string,
): number {
  const styles = estilos();

  hoja.mergeCells(`A${fila}:D${fila}`);
  const titleCell = hoja.getCell(`A${fila}`);
  titleCell.value = `${packageName.toUpperCase()}`;
  titleCell.style = styles.packageTitleStyle;
  hoja.getRow(fila).height = 35;
  fila += 2;

  return fila;
}

export function addExecutiveSummary(
  hoja: ExcelJS.Worksheet,
  fila: number,
  paquete: Paquete,
): number {
  const palette = PALETA;

  // Obtener primer destino para mostrar
  const primerDestino =
    paquete.destinos && paquete.destinos.length > 0
      ? [
          paquete.destinos[0].ciudad,
          paquete.destinos[0].estado,
          paquete.destinos[0].pais,
        ]
          .filter(Boolean)
          .join(', ')
      : 'No especificado';

  // Título "RESUMEN"
  hoja.mergeCells(`A${fila}:D${fila}`);
  const summaryTitle = hoja.getCell(`A${fila}`);
  summaryTitle.value = '💼 RESUMEN DE COTIZACIÓN';
  summaryTitle.style = {
    font: {
      name: 'Segoe UI',
      size: 12,
      bold: true,
      color: { argb: palette.primary },
    },
    alignment: { vertical: 'middle', horizontal: 'center' },
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'E8F4FD' } },
    // Sin bordes
  };
  hoja.getRow(fila).height = 25;
  fila += 1;

  // Duración y destino
  hoja.mergeCells(`A${fila}:D${fila}`);
  const durationCell = hoja.getCell(`A${fila}`);
  durationCell.value = `⏱️ Duración: ${paquete.duracion_dias} días  •  📍 Destino: ${primerDestino}`;
  durationCell.style = {
    font: { name: 'Segoe UI', size: 10, color: { argb: palette.secondary } },
    alignment: { vertical: 'middle', horizontal: 'center' },
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'F8F9FA' } },
    // Sin bordes
  };
  hoja.getRow(fila).height = 20;
  fila += 1;

  // Precio destacado
  hoja.mergeCells(`A${fila}:D${fila}`);
  const priceCell = hoja.getCell(`A${fila}`);
  let priceText = `💰 PRECIO TOTAL: ${formatearPrecio(paquete.precio_total, paquete.moneda)}`;

  // Agregar descuento si existe
  if (paquete.descuento && paquete.descuento > 0) {
    priceText += `  🎁 Descuento: ${formatearPrecio(paquete.descuento, paquete.moneda)}`;
  }

  priceCell.value = priceText;
  priceCell.style = {
    font: {
      name: 'Segoe UI',
      size: 14,
      bold: true,
      color: { argb: palette.success },
    },
    alignment: { vertical: 'middle', horizontal: 'center' },
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'F8F9FA' } },
    // Sin bordes
  };
  hoja.getRow(fila).height = 30;
  fila += 1;

  // Precio por persona si aplica
  if (paquete.personas && paquete.personas > 0) {
    hoja.mergeCells(`A${fila}:D${fila}`);
    const perPersonCell = hoja.getCell(`A${fila}`);
    const pricePerPerson = paquete.precio_total / paquete.personas;
    perPersonCell.value = `👥 ${paquete.personas} ${paquete.personas === 1 ? 'persona' : 'personas'}  •  ${formatearPrecio(pricePerPerson, paquete.moneda)} por persona`;
    perPersonCell.style = {
      font: { name: 'Segoe UI', size: 11, color: { argb: palette.primary } },
      alignment: { vertical: 'middle', horizontal: 'center' },
      fill: {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'F8F9FA' },
      },
      // Sin bordes
    };
    hoja.getRow(fila).height = 22;
    fila += 1;
  }

  fila += 1;

  return fila;
}

export function addModernFooter(hoja: ExcelJS.Worksheet, fila: number): number {
  fila += 3;
  const palette = PALETA;

  // Llamada a acción
  hoja.mergeCells(`A${fila}:D${fila}`);
  const ctaCell = hoja.getCell(`A${fila}`);
  ctaCell.value =
    '🎯 ¿Listo para reservar? Contáctanos hoy y asegura tu aventura';
  ctaCell.style = {
    font: {
      name: 'Segoe UI',
      size: 12,
      bold: true,
      color: { argb: palette.primary },
    },
    alignment: { horizontal: 'center', vertical: 'middle' },
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF9E6' } },
  };
  hoja.getRow(fila).height = 30;
  fila += 1;

  // Información de contacto
  hoja.mergeCells(`A${fila}:D${fila}`);
  const contactCell = hoja.getCell(`A${fila}`);
  contactCell.value = `📞 ${CONTACTO.phone}  •  ✉️ ${CONTACTO.email}  •  🌐 ${CONTACTO.website}`;
  contactCell.style = {
    font: { name: 'Segoe UI', size: 10, color: { argb: palette.textDark } },
    alignment: { horizontal: 'center', vertical: 'middle' },
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'F8F9FA' } },
  };
  hoja.getRow(fila).height = 25;
  fila += 1;

  // Dirección
  hoja.mergeCells(`A${fila}:D${fila}`);
  const addressCell = hoja.getCell(`A${fila}`);
  addressCell.value = `📍 ${CONTACTO.address}`;
  addressCell.style = {
    font: { name: 'Segoe UI', size: 9, color: { argb: palette.textMuted } },
    alignment: { horizontal: 'center', vertical: 'middle' },
  };
  hoja.getRow(fila).height = 20;
  fila += 2;

  // Términos y validez
  hoja.mergeCells(`A${fila}:D${fila}`);
  const termsCell = hoja.getCell(`A${fila}`);
  termsCell.value =
    '📋 Cotización válida por 15 días. Sujeto a disponibilidad y cambios en tarifas.';
  termsCell.style = {
    font: {
      name: 'Segoe UI',
      size: 9,
      italic: true,
      color: { argb: palette.textMuted },
    },
    alignment: { horizontal: 'center', vertical: 'middle' },
  };
  hoja.getRow(fila).height = 20;
  fila += 1;

  // Copyright
  hoja.mergeCells(`A${fila}:D${fila}`);
  const footerCell = hoja.getCell(`A${fila}`);
  footerCell.value =
    '© 2025 Viadca - Expertos en crear experiencias inolvidables';
  footerCell.style = {
    font: {
      name: 'Segoe UI',
      size: 9,
      italic: true,
      color: { argb: PALETA.textMuted },
    },
    alignment: { horizontal: 'center' as const, vertical: 'middle' as const },
  };
  hoja.getRow(fila).height = 25;

  return fila;
}
