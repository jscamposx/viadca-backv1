/**
 * Puerto de almacenamiento de archivos.
 *
 * Deliberadamente **no** menciona Cloudinary ni Express. Hoy
 * `CloudinaryService.uploadFile` recibe un `Express.Multer.File`, lo que ata la
 * subida de imágenes al framework HTTP: un caso de uso no puede invocarla sin
 * fabricar un objeto de Express. Aquí el archivo se describe por lo que es.
 *
 * Es una clase abstracta y no una interfaz porque Nest necesita un valor en
 * tiempo de ejecución como token de inyección. Con una interfaz haría falta un
 * token de texto y `@Inject()` en cada consumidor.
 */

export interface ArchivoSubible {
  contenido: Buffer;
  nombreOriginal: string;
  mimeType: string;
  tamanoBytes: number;
}

export interface ArchivoAlmacenado {
  url: string;
  publicId: string;
}

export abstract class StoragePort {
  abstract subir(
    archivo: ArchivoSubible,
    carpeta?: string,
  ): Promise<ArchivoAlmacenado>;

  abstract subirVarios(
    archivos: ArchivoSubible[],
    carpeta?: string,
  ): Promise<ArchivoAlmacenado[]>;

  abstract eliminar(publicId: string): Promise<void>;

  abstract eliminarVarios(publicIds: string[]): Promise<void>;
}
