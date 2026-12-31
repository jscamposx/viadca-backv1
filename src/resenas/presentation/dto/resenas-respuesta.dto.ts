import { PaginatedResponse } from '../../../paquetes/dto/pagination.dto';

export class ResenaPublicaDto {
  /** El identificador que le da Google. */
  id: string;
  autor: string | null;
  autorFotoUrl: string | null;
  autorPerfilUrl: string | null;
  /** De 1 a 5. */
  calificacion: number;
  /** En español si Google la tradujo; si no, igual que `textoOriginal`. */
  texto: string | null;
  idioma: string | null;
  textoOriginal: string | null;
  idiomaOriginal: string | null;
  traducida: boolean;
  publicadoEn: Date | null;
  /** `AAAA-MM`. */
  mesVisita: string | null;
  /** La reseña en Google Maps. */
  url: string | null;
  /** Enlace para avisar a Google de un problema con la reseña. */
  urlDenuncia: string | null;
}

/** Los datos de las estrellas. Todo a `null` mientras no se haya sincronizado. */
export class ResumenResenasDto {
  placeId: string | null;
  nombre: string | null;
  calificacionMedia: number | null;
  /** Las que cuenta Google: más que `pagination.totalItems`, que son las guardadas. */
  totalResenas: number;
  urlPerfil: string | null;
  sincronizadoEn: Date | null;
}

export class ResenasPaginadasDto extends PaginatedResponse<ResenaPublicaDto> {
  resumen: ResumenResenasDto;
}
