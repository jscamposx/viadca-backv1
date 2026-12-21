import * as ExcelJS from 'exceljs';
import { Paquete } from '../../paquetes/entidades/paquete.entity';
import {
  agruparNumero,
  calificacionEnEstrellas,
  formatearPrecio,
  urlPublicaDelPaquete,
} from './formato';
import {
  addInfoCard,
  addInfoCardWithLink,
  addModernSection,
  addModernTable,
  addSectionSpacer,
} from './primitivas';

/**
 * Las secciones de contenido de la hoja principal: información general,
 * destinos, alojamiento, itinerario y datos del cliente.
 *
 * Son las que de verdad dependen de las primitivas de dibujo, y las únicas del
 * módulo que lo hacen. Siguen el mismo trato que el resto: reciben la fila en la
 * que empiezan y devuelven en cuál terminan.
 *
 * `urlBasePublica` entra por parámetro hasta `buildModernBasicInfo` porque es la
 * única que pinta el enlace al paquete. Antes era un campo de la clase, y con él
 * se arrastraba a todas las demás.
 */
export function buildModernBasicInfo(
  hoja: ExcelJS.Worksheet,
  fila: number,
  urlBasePublica: string,
  basicFields: Array<[string, string]>,
  paquete: Paquete,
): number {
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
      ? ['Precio Vuelo', formatearPrecio(paquete.precio_vuelo, paquete.moneda)]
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
        hyperlink: urlDelPaquete(urlBasePublica, paquete.codigoUrl),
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
        fila = addInfoCardWithLink(
          hoja,
          fila,
          '',
          field,
          value.text,
          value.hyperlink,
        );
      } else {
        fila = addInfoCard(
          hoja,
          fila,
          '',
          field,
          (value as string) || (field === 'Cliente' ? '' : 'No especificado'),
          isHighlight,
        );
      }
    });

  fila = addSectionSpacer(fila);

  return fila;
}

export function buildModernDestinos(
  hoja: ExcelJS.Worksheet,
  fila: number,
  destinos: any[],
): number {
  fila = addModernSection(hoja, fila, 'DESTINOS DEL VIAJE');

  const tableData = destinos
    .sort((a, b) => a.orden - b.orden)
    .map((destino) => [destino.orden.toString(), destino.destino]);

  fila = addModernTable(hoja, fila, ['Orden', 'Destino'], tableData);
  fila = addSectionSpacer(fila);

  return fila;
}

export function buildModernHotel(
  hoja: ExcelJS.Worksheet,
  fila: number,
  hotel: any,
): number {
  fila = addModernSection(hoja, fila, 'ALOJAMIENTO');

  fila = addInfoCard(hoja, fila, '', 'Nombre del Hotel', hotel.nombre);
  fila = addInfoCard(
    hoja,
    fila,
    '',
    'Calificación',
    calificacionEnEstrellas(hotel.estrellas),
  );
  fila = addInfoCard(
    hoja,
    fila,
    '',
    'Total de Calificaciones',
    agruparNumero(hotel.total_calificaciones),
  );

  fila = addSectionSpacer(fila);

  return fila;
}

function urlDelPaquete(urlBasePublica: string, codigoUrl: string): string {
  return urlPublicaDelPaquete(codigoUrl, urlBasePublica);
}
