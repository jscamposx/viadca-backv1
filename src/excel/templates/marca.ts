/**
 * Textos y datos de contacto de la agencia.
 *
 * El propio archivo de la plantilla los rotulaba como «SECCIÓN 1:
 * CONFIGURACIÓN — modifica aquí colores, textos y contacto», pero vivían como
 * estáticos privados de la clase, así que para cambiar un teléfono había que
 * entrar en un archivo de 1.400 líneas y para leerlos desde otro módulo no
 * había forma.
 *
 * Son datos, no comportamiento. Si algún día han de salir de la base de datos o
 * de la configuración, este es el único archivo que cambia.
 */

/**
 * TEXTOS Y ETIQUETAS
 * Modificar estos textos para cambiar los títulos de las secciones
 */
export const TEXTS = {
  mainTitle: 'COTIZACIÓN DE VIAJE',
  quotation: 'COTIZACIÓN',
  basicInfo: 'INFORMACIÓN DEL PAQUETE',
  priceBreakdown: 'DESGLOSE DE PRECIOS',
  includes: 'QUÉ INCLUYE',
  notIncludes: 'QUÉ NO INCLUYE',
  requirements: 'REQUISITOS',
  notes: 'NOTAS IMPORTANTES',
  destinations: 'DESTINOS DEL VIAJE',
  hotel: 'ALOJAMIENTO',
  itinerary: 'ITINERARIO DETALLADO',
  contact: 'INFORMACIÓN DE CONTACTO',
};

/**
 * INFORMACIÓN DE CONTACTO
 * Modificar estos datos con la información real de la empresa
 */
export const DEFAULT_CONTACT = {
  phone: '999 242 3321',
  email: 'viadca@zafirotours.mx',
  whatsapp: '5216181098565',
  address: 'Mascareñas #803, Durango Dgo, México. 34000, Durango, Mexico',
  website: 'www.viadca.app',
};

/**
 * CONFIGURACIÓN DEL LOGO
 * Ajusta la posición y tamaño del logo en el header
 */
export const LOGO_CONFIG = {
  // Posición horizontal (col): 0=columna A, 1=columna B, etc.
  // Valores decimales para posición intermedia (ej: 1.3 = entre B y C)
  positionCol: 2.9,

  // Posición vertical (row): relativa al currentRow
  positionRow: -1,

  // Dimensiones del logo en pixels
  width: 180,
  height: 115,
};
