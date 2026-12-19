import * as ExcelJS from 'exceljs';
import { URL_PUBLICA_POR_DEFECTO } from './formato';
import { addModernSection } from './primitivas';
import { Paquete } from '../../paquetes/entidades/paquete.entity';
import { crearHojaDeDetalles } from './hoja-detalles';
import {
  addBrandHeader,
  addExecutiveSummary,
  addModernFooter,
  addPackageTitle,
} from './marca-y-pie';
import {
  buildModernBasicInfo,
  buildModernDestinos,
  buildModernHotel,
} from './secciones-contenido';
import {
  addConditionalFormatting,
  createWorksheet,
  generateBuffer,
  setupWorkbookMetadata,
} from './libro';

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
  readonly workbook: ExcelJS.Workbook;
  worksheet: ExcelJS.Worksheet;
  currentRow: number = 1;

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
    setupWorkbookMetadata(this.workbook);
    this.worksheet = createWorksheet(this.workbook);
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
    this.currentRow = buildModernBasicInfo(
      this.worksheet,
      this.currentRow,
      this.urlBasePublica,
      formattedData.basicFields,
      paquete,
    );

    if (paquete.destinos && paquete.destinos.length > 0) {
      this.currentRow = buildModernDestinos(
        this.worksheet,
        this.currentRow,
        paquete.destinos.map((d) => ({
          orden: d.orden,
          destino: [d.ciudad, d.estado, d.pais].filter(Boolean).join(', '),
        })),
      );
    }

    if (paquete.hotel) {
      this.currentRow = buildModernHotel(
        this.worksheet,
        this.currentRow,
        paquete.hotel,
      );
    }

    // Sección de mayoristas eliminada - ya no se muestra en el Excel

    this.currentRow = addModernFooter(this.worksheet, this.currentRow);

    crearHojaDeDetalles(this.workbook, paquete, clienteName);
  }

  // Método buildModernMayoristas eliminado - ya no se usa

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

    addConditionalFormatting(template.worksheet);

    const buffer = await generateBuffer(
      template.workbook,
      template.worksheet,
      template.currentRow,
    );

    return { template, buffer };
  }
}
