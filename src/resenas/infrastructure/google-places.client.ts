import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosError } from 'axios';
import { ResenasConfig } from '../../core/config';
import { LugarConResenas, Resena, ResenasGooglePort } from '../domain/resena';

/**
 * Cliente de la **Places API (New)**, la vía actual; la clásica
 * (`maps.googleapis.com/maps/api/place/details`) solo la conservan los proyectos
 * que ya la usaban.
 *
 * Comprobado en la referencia de la API: `reviews` trae 5 como mucho, por
 * relevancia y no por fecha, y no hay parámetro para paginar ni para reordenar.
 * https://developers.google.com/maps/documentation/places/web-service/reference/rest/v1/places
 */
const URL_BASE = 'https://places.googleapis.com/v1/places';

/** Obligatorio, y sin espacios: Google rechaza la petición si no va así. */
const CAMPOS = 'displayName,googleMapsUri,rating,userRatingCount,reviews';

const TIEMPO_LIMITE_MS = 10_000;

interface TextoGoogle {
  text?: string;
  languageCode?: string;
}

interface ResenaGoogle {
  name?: string;
  rating?: number;
  text?: TextoGoogle;
  originalText?: TextoGoogle;
  authorAttribution?: {
    displayName?: string;
    uri?: string;
    photoUri?: string;
  };
  publishTime?: string;
  visitDate?: { year?: number; month?: number };
  googleMapsUri?: string;
  flagContentUri?: string;
}

/** Todo es opcional: Google omite los campos que no tienen valor. */
interface LugarGoogle {
  displayName?: TextoGoogle;
  googleMapsUri?: string;
  rating?: number;
  userRatingCount?: number;
  reviews?: ResenaGoogle[];
}

@Injectable()
export class GooglePlacesClient extends ResenasGooglePort {
  private readonly logger = new Logger(GooglePlacesClient.name);
  private readonly apiKey: string | undefined;

  constructor(configService: ConfigService) {
    super();
    this.apiKey = configService.get<ResenasConfig>('resenas')!.apiKey;
  }

  async obtenerLugar(placeId: string): Promise<LugarConResenas> {
    const lugar = await this.pedir(placeId);
    const recibidas = lugar.reviews ?? [];
    const resenas = recibidas
      .map((resena) => aResena(placeId, resena))
      .filter((resena) => resena !== null);

    if (resenas.length < recibidas.length) {
      this.logger.warn(
        `Reseñas descartadas por no traer identificador o una calificación de 1 a 5: ${recibidas.length - resenas.length}.`,
      );
    }

    return {
      datos: {
        placeId,
        nombre: lugar.displayName?.text ?? null,
        calificacionMedia: lugar.rating ?? null,
        totalResenas: lugar.userRatingCount ?? 0,
        urlPerfil: lugar.googleMapsUri ?? null,
      },
      resenas,
    };
  }

  private async pedir(placeId: string): Promise<LugarGoogle> {
    try {
      const { data } = await axios.get<LugarGoogle>(
        `${URL_BASE}/${encodeURIComponent(placeId)}`,
        {
          // Sin esto Google contesta en inglés y traduce lo que está en español.
          params: { languageCode: 'es' },
          headers: {
            'X-Goog-Api-Key': this.apiKey,
            'X-Goog-FieldMask': CAMPOS,
          },
          timeout: TIEMPO_LIMITE_MS,
        },
      );

      return data;
    } catch (error) {
      // Google nombra la clave en algunos mensajes, como el de clave suspendida.
      throw new Error(motivoDelFallo(error).replaceAll(this.apiKey!, '***'));
    }
  }
}

/**
 * `null` si no sirve: sin `name` no hay con qué hacer el upsert y se duplicaría
 * cada mes, y sin estrellas no hay nada que pintar.
 */
function aResena(placeId: string, resena: ResenaGoogle): Resena | null {
  const { name, rating, text, originalText, authorAttribution } = resena;

  if (!name || !rating || rating < 1 || rating > 5) {
    return null;
  }

  const texto = text?.text ?? null;
  const textoOriginal = originalText?.text ?? null;

  return {
    resenaId: name,
    placeId,
    autorNombre: authorAttribution?.displayName ?? null,
    autorFotoUrl: authorAttribution?.photoUri ?? null,
    autorUrl: authorAttribution?.uri ?? null,
    calificacion: rating,
    texto,
    idioma: text?.languageCode ?? null,
    textoOriginal,
    idiomaOriginal: originalText?.languageCode ?? null,
    // La API nueva no trae el `translated` de la clásica. Se comparan los textos
    // y no los idiomas, que pueden venir como `es` y `es-419` sin haber
    // traducción de por medio.
    traducida: Boolean(texto && textoOriginal && texto !== textoOriginal),
    publicadoEn: aFecha(resena.publishTime),
    mesVisita: aMes(resena.visitDate),
    url: resena.googleMapsUri ?? null,
    urlDenuncia: resena.flagContentUri ?? null,
  };
}

function aFecha(valor: string | undefined): Date | null {
  const fecha = new Date(valor ?? NaN);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

function aMes(fecha: ResenaGoogle['visitDate']): string | null {
  return fecha?.year && fecha.month
    ? `${fecha.year}-${String(fecha.month).padStart(2, '0')}`
    : null;
}

/**
 * Solo el estado y el mensaje de Google. El error de axios entero no puede salir
 * de aquí: lleva la clave en `config.headers` y acabaría en los logs.
 */
function motivoDelFallo(error: unknown): string {
  const { response, message } = error as AxiosError<{
    error?: { status: string; message: string };
  }>;

  if (!response) {
    return `No se pudo contactar con Google: ${message}`;
  }

  const detalle = response.data?.error;

  return detalle
    ? `Google respondió ${response.status} ${detalle.status}: ${detalle.message}`
    : `Google respondió ${response.status}: ${message}`;
}
