/**
 * Los datos de contacto del sitio, en el vocabulario de la API.
 *
 * Fíjate en que aquí **no** aparecen `num_telefono` ni `correo_electronico`:
 * esos son nombres de columna, y traducirlos es trabajo del repositorio. Antes
 * el servicio los conocía, así que renombrar una columna obligaba a tocar
 * lógica de aplicación.
 *
 * Esto importa ya mismo: la Fase 1 renombra la tabla `contacto` a
 * `configuracion_contacto`. Con esta separación, ese cambio toca un archivo de
 * `infrastructure/` y nada más.
 */
export interface DatosContacto {
  telefono: string | null;
  email: string | null;
  whatsapp: string | null;
  direccion: string | null;
  horario: string | null;
  facebook: string | null;
  instagram: string | null;
  tiktok: string | null;
  youtube: string | null;
}

/** Todos los campos a null: lo que se devuelve cuando no hay fila todavía. */
export const CONTACTO_VACIO: DatosContacto = {
  telefono: null,
  email: null,
  whatsapp: null,
  direccion: null,
  horario: null,
  facebook: null,
  instagram: null,
  tiktok: null,
  youtube: null,
};

/**
 * Puerto de persistencia.
 *
 * La tabla guarda **una sola fila**: es configuración del sitio, no un listado.
 * Por eso no hay `buscarPorId` ni paginación, y `guardar` no recibe
 * identificador.
 */
export abstract class ContactoRepositoryPort {
  /** `null` si todavía no hay fila. */
  abstract obtener(): Promise<DatosContacto | null>;

  /** Crea la fila si no existe. Devuelve lo que quedó guardado. */
  abstract guardar(datos: DatosContacto): Promise<DatosContacto>;
}
