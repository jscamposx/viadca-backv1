/**
 * El vocabulario del módulo de reseñas.
 *
 * Aquí no hay nombres de columna ni nombres de la API de Google: los primeros
 * los traduce el repositorio y los segundos el cliente. Cambiar de proveedor o
 * de esquema no toca los casos de uso.
 */

export interface Resena {
  /** `places/{placeId}/reviews/{review}`: la identidad que usa el upsert. */
  resenaId: string;
  placeId: string;
  autorNombre: string | null;
  autorFotoUrl: string | null;
  autorUrl: string | null;
  /** De 1 a 5. */
  calificacion: number;
  texto: string | null;
  idioma: string | null;
  textoOriginal: string | null;
  idiomaOriginal: string | null;
  /** `texto` es una traducción de `textoOriginal`. */
  traducida: boolean;
  publicadoEn: Date | null;
  /** `AAAA-MM`: Google solo da el mes de la visita. */
  mesVisita: string | null;
  url: string | null;
  /** Enlace para avisar a Google de un problema con la reseña. */
  urlDenuncia: string | null;
}

/** Lo que Google dice del lugar en conjunto; es lo que pinta las estrellas. */
export interface DatosLugar {
  placeId: string;
  nombre: string | null;
  /** Media de **todas** sus reseñas, no de las pocas que se guardan aquí. */
  calificacionMedia: number | null;
  /** Las que cuenta Google, incluidas las que solo tienen estrellas. */
  totalResenas: number;
  urlPerfil: string | null;
}

export interface ResumenLugar extends DatosLugar {
  /** Última sincronización que terminó bien. Decide si toca otra. */
  sincronizadoEn: Date;
}

export interface LugarConResenas {
  datos: DatosLugar;
  resenas: Resena[];
}

export type ResultadoSincronizacion =
  | { estado: 'sincronizado'; nuevas: number; actualizadas: number }
  /** Aún no ha pasado un mes desde la última. */
  | { estado: 'al-dia' }
  /** Ya hay otra corriendo en este proceso. */
  | { estado: 'en-curso' }
  | { estado: 'sin-credenciales' }
  | { estado: 'fallo-google'; motivo: string };

export abstract class ResenasGooglePort {
  /**
   * Google entrega **como mucho 5 reseñas**, las que considera más relevantes, y
   * no hay forma de pedir más. Si falla, el mensaje del error se puede enseñar:
   * nunca lleva la clave.
   */
  abstract obtenerLugar(placeId: string): Promise<LugarConResenas>;
}

export interface ResultadoUpsert {
  nuevas: number;
  actualizadas: number;
}

export interface PaginaResenas {
  resenas: Resena[];
  total: number;
}

export abstract class ResenasRepositoryPort {
  /**
   * Inserta las que falten y actualiza las que ya estén, emparejando por
   * `resenaId`. Nunca borra, y una reseña oculta a mano sigue oculta.
   */
  abstract upsertResenas(resenas: Resena[]): Promise<ResultadoUpsert>;

  /** Las visibles de un lugar, de la más nueva a la más antigua. */
  abstract listarResenas(
    placeId: string,
    saltar: number,
    limite: number,
  ): Promise<PaginaResenas>;

  abstract obtenerResumen(placeId: string): Promise<ResumenLugar | null>;

  abstract guardarResumen(resumen: ResumenLugar): Promise<void>;
}
