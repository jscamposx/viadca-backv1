import { Logger } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { Paquete } from '../../paquetes/entidades/paquete.entity';
import * as fs from 'fs';
import { TEXTS as TEXTOS } from './marca';
import { crearHojaDeDetalles } from './hoja-detalles';
import {
  addInfoCard,
  addInfoCardWithLink,
  addModernSection,
  addModernTable,
  addSectionSpacer,
} from './primitivas';
import {
  addBrandHeader,
  addExecutiveSummary,
  addModernFooter,
  addPackageTitle,
} from './marca-y-pie';
import {
  agruparNumero,
  calificacionEnEstrellas,
  formatearPrecio,
  URL_PUBLICA_POR_DEFECTO,
  urlPublicaDelPaquete,
} from './formato';
import {
  bordesSutiles,
  estilos,
  PALETA,
} from './estilos';
import * as path from 'path';

const logger = new Logger('PaqueteExcelTemplate');

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * PLANTILLA DE EXCEL PARA COTIZACIONES DE PAQUETES VIADCA
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Este archivo genera un Excel profesional con 2 hojas:
 * 1. "Información del Paquete" - Resumen ejecutivo y datos principales
 * 2. "Detalles del Paquete" - Información detallada (incluye, requisitos, itinerario)
 *
 * ESTRUCTURA:
 * - SECCIÓN 1: CONFIGURACIÓN (colores, textos, contacto)
 * - SECCIÓN 2: INICIALIZACIÓN (constructor, metadata, worksheet)
 * - SECCIÓN 3: ESTILOS (definición de estilos reutilizables)
 * - SECCIÓN 4: HEADER Y FOOTER (logo, contacto, copyright)
 * - SECCIÓN 5: SECCIONES DE CONTENIDO (resumen, información general, tablas)
 * - SECCIÓN 6: SEGUNDA HOJA (detalles del paquete)
 * - SECCIÓN 7: GENERACIÓN FINAL (export del buffer)
 */

export class PaqueteExcelTemplate {
  private workbook: ExcelJS.Workbook;
  private worksheet: ExcelJS.Worksheet;
  private currentRow: number = 1;

  // ═══════════════════════════════════════════════════════════════════════════
  // SECCIÓN 1: CONFIGURACIÓN - Modifica aquí colores, textos y contacto
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * PALETA DE COLORES
   * Modificar estos valores para cambiar los colores del Excel
   * Formato: Hexadecimal sin # (ejemplo: 'FF0000' para rojo)
   */

  // ═══════════════════════════════════════════════════════════════════════════
  // SECCIÓN 2: INICIALIZACIÓN
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * `urlBasePublica` entra por parámetro porque el dominio estaba escrito a
   * mano dentro de la plantilla, teniendo `FRONTEND_URL` validada en la
   * configuración desde la Fase 0. El valor por defecto es el que había, así
   * que una llamada sin argumento se comporta igual que antes.
   */
  constructor(
    private readonly urlBasePublica: string = URL_PUBLICA_POR_DEFECTO,
  ) {
    this.workbook = new ExcelJS.Workbook();
    this.setupWorkbookMetadata();
    this.createWorksheet();
  }

  private urlDelPaquete(codigoUrl: string): string {
    return urlPublicaDelPaquete(codigoUrl, this.urlBasePublica);
  }

  /**
   * Configura los metadatos del archivo Excel
   */
  private setupWorkbookMetadata(): void {
    this.workbook.creator = 'Viadca Sistema';
    this.workbook.lastModifiedBy = 'Viadca Sistema';
    this.workbook.created = new Date();
    this.workbook.modified = new Date();
    this.workbook.company = 'Viadca';
    this.workbook.category = 'Turismo';
  }

  /**
   * Crea la hoja principal del Excel con configuración de página
   */
  private createWorksheet(): void {
    this.worksheet = this.workbook.addWorksheet('Información del Paquete', {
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
    this.worksheet.columns = [
      { key: 'icon', width: 7 }, // Columna A - Iconos
      { key: 'campo', width: 28 }, // Columna B - Etiquetas
      { key: 'valor', width: 62 }, // Columna C - Valores
      { key: 'extra', width: 20 }, // Columna D - Extra
    ];
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SECCIÓN 3: ESTILOS
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Define todos los estilos reutilizables del Excel
   * Retorna un objeto con estilos predefinidos para diferentes elementos
   */

  // ═══════════════════════════════════════════════════════════════════════════
  // SECCIÓN 4: HEADER Y FOOTER
  // ═══════════════════════════════════════════════════════════════════════════

  buildTemplate(
    paquete: Paquete,
    formattedData: any,
    clienteName?: string,
  ): void {
    this.currentRow = addBrandHeader(
      this.workbook,
      this.worksheet,
      this.currentRow,
    );

    this.currentRow = addPackageTitle(
      this.worksheet,
      this.currentRow,
      paquete.titulo,
    );

    // Resumen ejecutivo destacado con precio
    this.currentRow = addExecutiveSummary(
      this.worksheet,
      this.currentRow,
      paquete,
    );

    this.currentRow = addModernSection(
      this.worksheet,
      this.currentRow,
      'INFORMACIÓN GENERAL',
    );
    this.buildModernBasicInfo(formattedData.basicFields, paquete);

    if (paquete.destinos && paquete.destinos.length > 0) {
      this.buildModernDestinos(
        paquete.destinos.map((d) => ({
          orden: d.orden,
          destino: [d.ciudad, d.estado, d.pais].filter(Boolean).join(', '),
        })),
      );
    }

    if (paquete.hotel) {
      this.buildModernHotel(paquete.hotel);
    }

    // Sección de mayoristas eliminada - ya no se muestra en el Excel

    this.currentRow = addModernFooter(this.worksheet, this.currentRow);

    crearHojaDeDetalles(this.workbook, paquete, clienteName);
  }

  private buildModernBasicInfo(
    basicFields: Array<[string, string]>,
    paquete: Paquete,
  ): void {
    const customFields: Array<
      [string, string | { text: string; hyperlink: string }] | null
    > = [
      ['Cliente', ''],
      ['Título', paquete.titulo],
      ['Precio Total', formatearPrecio(paquete.precio_total, paquete.moneda)],
      // Desglose: Precio por persona solo si personas está definido
      paquete.personas && paquete.personas > 0
        ? [
            'Precio por Persona',
            formatearPrecio(
              paquete.precio_total / paquete.personas,
              paquete.moneda,
            ),
          ]
        : null,
      // Personas solo si está definido
      paquete.personas && paquete.personas > 0
        ? [
            'Personas',
            `${paquete.personas} ${paquete.personas === 1 ? 'persona' : 'personas'}`,
          ]
        : null,
      // Precio vuelo solo si tiene valor
      paquete.precio_vuelo && paquete.precio_vuelo > 0
        ? [
            'Precio Vuelo',
            formatearPrecio(paquete.precio_vuelo, paquete.moneda),
          ]
        : null,
      // Precio hospedaje solo si tiene valor
      paquete.precio_hospedaje && paquete.precio_hospedaje > 0
        ? [
            'Precio Hospedaje',
            formatearPrecio(paquete.precio_hospedaje, paquete.moneda),
          ]
        : null,
      // Descuento solo si es mayor a 0
      paquete.descuento && paquete.descuento > 0
        ? ['Descuento', formatearPrecio(paquete.descuento, paquete.moneda)]
        : null,
      // Anticipo solo si tiene valor
      paquete.anticipo && paquete.anticipo > 0
        ? ['Anticipo', formatearPrecio(paquete.anticipo, paquete.moneda)]
        : null,
      ['Duración', `${paquete.duracion_dias} días`],
      [
        'Sitio Web',
        {
          text: 'Ver paquete online',
          hyperlink: this.urlDelPaquete(paquete.codigoUrl),
        },
      ],
      ['Origen', paquete.origen],
      [
        'Fecha Inicio',
        paquete.fecha_inicio
          ? new Date(paquete.fecha_inicio).toLocaleDateString('es-ES')
          : 'No especificada',
      ],
      [
        'Fecha Fin',
        paquete.fecha_fin
          ? new Date(paquete.fecha_fin).toLocaleDateString('es-ES')
          : 'No especificada',
      ],
    ];

    // Filtrar campos null (los opcionales sin valor)
    customFields
      .filter(
        (
          field,
        ): field is [string, string | { text: string; hyperlink: string }] =>
          field !== null,
      )
      .forEach(([field, value]) => {
        const isHighlight = false;

        if (typeof value === 'object' && value.hyperlink) {
          this.currentRow = addInfoCardWithLink(
            this.worksheet,
            this.currentRow,
            '',
            field,
            value.text,
            value.hyperlink,
          );
        } else {
          this.currentRow = addInfoCard(
            this.worksheet,
            this.currentRow,
            '',
            field,
            (value as string) || (field === 'Cliente' ? '' : 'No especificado'),
            isHighlight,
          );
        }
      });

    this.currentRow = addSectionSpacer(this.currentRow);
  }

  private buildModernDestinos(destinos: any[]): void {
    this.currentRow = addModernSection(
      this.worksheet,
      this.currentRow,
      'DESTINOS DEL VIAJE',
    );

    const tableData = destinos
      .sort((a, b) => a.orden - b.orden)
      .map((destino) => [destino.orden.toString(), destino.destino]);

    this.currentRow = addModernTable(
      this.worksheet,
      this.currentRow,
      ['Orden', 'Destino'],
      tableData,
    );
    this.currentRow = addSectionSpacer(this.currentRow);
  }

  private buildModernHotel(hotel: any): void {
    this.currentRow = addModernSection(
      this.worksheet,
      this.currentRow,
      'ALOJAMIENTO',
    );

    this.currentRow = addInfoCard(
      this.worksheet,
      this.currentRow,
      '',
      'Nombre del Hotel',
      hotel.nombre,
    );
    this.currentRow = addInfoCard(
      this.worksheet,
      this.currentRow,
      '',
      'Calificación',
      calificacionEnEstrellas(hotel.estrellas),
    );
    this.currentRow = addInfoCard(
      this.worksheet,
      this.currentRow,
      '',
      'Total de Calificaciones',
      agruparNumero(hotel.total_calificaciones),
    );

    this.currentRow = addSectionSpacer(this.currentRow);
  }

  private buildModernItinerario(itinerarios: any[]): void {
    this.currentRow = addModernSection(
      this.worksheet,
      this.currentRow,
      'ITINERARIO DETALLADO',
    );

    itinerarios
      .sort((a, b) => a.dia_numero - b.dia_numero)
      .forEach((itinerario, index) => {
        this.currentRow = addInfoCard(
          this.worksheet,
          this.currentRow,
          '',
          `Día ${itinerario.dia_numero}`,
          itinerario.descripcion,
        );
      });

    this.currentRow = addSectionSpacer(this.currentRow);
  }

  // Método buildModernMayoristas eliminado - ya no se usa

  async generateBuffer(): Promise<Buffer> {
    this.worksheet.views = [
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

    this.worksheet.pageSetup.margins = {
      left: 0.3,
      right: 0.3,
      top: 0.5,
      bottom: 0.5,
      header: 0.2,
      footer: 0.2,
    };

    this.worksheet.pageSetup.printArea = `A1:D${this.currentRow + 5}`;
    this.worksheet.pageSetup.scale = 85;

    // Forzar recálculo al abrir y mejorar compatibilidad
    this.workbook.calcProperties.fullCalcOnLoad = true;

    const buffer = await this.workbook.xlsx.writeBuffer({
      useStyles: true,
      useSharedStrings: true,
    } as ExcelJS.stream.xlsx.WorkbookWriterOptions);
    return Buffer.from(buffer as ArrayBuffer);
  }

  private addCustomDataValidation(cellRef: string, options: string[]): void {
    this.worksheet.getCell(cellRef).dataValidation = {
      type: 'list',
      allowBlank: false,
      formulae: ['"' + options.join(',') + '"'],
      showErrorMessage: true,
      errorTitle: 'Valor inválido',
      error: 'Por favor seleccione un valor de la lista.',
    };
  }

  private addConditionalFormatting(): void {
    const palette = PALETA;

    this.worksheet.addConditionalFormatting({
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

    this.worksheet.addConditionalFormatting({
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

  private addSimpleChart(dataRange: string, title: string): void {
    const chartData = {
      title: title,
      dataRange: dataRange,
      type: 'column',
    };
  }

  async generatePDF(): Promise<Buffer> {
    return this.generateBuffer();
  }

  private validatePackageData(paquete: Paquete): {
    isValid: boolean;
    errors: string[];
  } {
    const errors: string[] = [];

    if (!paquete.titulo) errors.push('El título del paquete es requerido');
    if (!paquete.precio_total || paquete.precio_total <= 0)
      errors.push('El precio debe ser mayor a 0');
    if (!paquete.duracion_dias || paquete.duracion_dias <= 0)
      errors.push('La duración debe ser mayor a 0');

    return {
      isValid: errors.length === 0,
      errors,
    };
  }

  static async createTemplate(
    paquete: Paquete,
    formattedData: any,
    clienteName?: string,
    urlBasePublica: string = URL_PUBLICA_POR_DEFECTO,
  ): Promise<
    | { template: PaqueteExcelTemplate; buffer: Buffer }
    | { error: string; errors: string[] }
  > {
    const template = new PaqueteExcelTemplate(urlBasePublica);

    const validation = template.validatePackageData(paquete);
    if (!validation.isValid) {
      return {
        error: 'Datos del paquete inválidos',
        errors: validation.errors,
      };
    }

    template.buildTemplate(paquete, formattedData, clienteName);

    template.addConditionalFormatting();

    const buffer = await template.generateBuffer();

    return { template, buffer };
  }

  private getColorsByCategory(categoria: string): {
    primary: string;
    secondary: string;
    accent: string;
  } {
    const palette = PALETA;
    const colorSchemes: {
      [key: string]: { primary: string; secondary: string; accent: string };
    } = {
      playa: { primary: '74b9ff', secondary: '0984e3', accent: 'fd79a8' },
      montaña: { primary: '00b894', secondary: '00a085', accent: 'fdcb6e' },
      ciudad: { primary: '6c5ce7', secondary: '5f3dc4', accent: 'a29bfe' },
      aventura: { primary: 'e17055', secondary: 'd63031', accent: 'fab1a0' },
      cultural: { primary: 'fdcb6e', secondary: 'e84393', accent: 'fd79a8' },
      default: {
        primary: palette.primary,
        secondary: palette.secondary,
        accent: palette.accent,
      },
    };

    return colorSchemes[categoria.toLowerCase()] || colorSchemes.default;
  }

  private addAdvancedMetadata(paquete: Paquete): void {
    this.workbook.title = `Paquete Turístico - ${paquete.titulo}`;
    this.workbook.subject = 'Información detallada del paquete turístico';
    this.workbook.keywords = `turismo,viaje,paquete,${paquete.titulo},viadca`;
    this.workbook.description = `Documento generado automáticamente con la información completa del paquete turístico ${paquete.titulo}`;
    this.workbook.manager = 'Sistema Viadca';
    this.workbook.company = 'Viadca';
  }

  private addClientInfo(clienteName: string): void {
    const styles = estilos();
    const palette = PALETA;

    this.worksheet.mergeCells(`A${this.currentRow}:D${this.currentRow}`);
    const clientCell = this.worksheet.getCell(`A${this.currentRow}`);
    clientCell.value = `Cliente: ${clienteName}`;
    clientCell.style = {
      font: {
        name: 'Segoe UI',
        size: 14,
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
      border: bordesSutiles(),
    };
    this.worksheet.getRow(this.currentRow).height = 30;
    this.currentRow += 2;
  }
}
