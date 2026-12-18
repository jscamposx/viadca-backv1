import { Injectable } from '@nestjs/common';
import { CloudinaryService } from '../../cloudinary/cloudinary.service';
import {
  ArchivoAlmacenado,
  ArchivoSubible,
  StoragePort,
} from '../../shared/ports/storage.port';

/**
 * Adaptador de `StoragePort` sobre Cloudinary.
 *
 * Envuelve a `CloudinaryService` en vez de reescribirlo: el servicio actual ya
 * gestiona reintentos, validación de tamaño y `upload_preset`, y duplicarlo
 * sería arriesgar una regresión a cambio de nada. Lo que aporta este adaptador
 * es la frontera: a partir de aquí los consumidores piden `StoragePort` y dejan
 * de conocer Cloudinary.
 *
 * Aquí es donde se traduce `ArchivoSubible` al `Express.Multer.File` que espera
 * el servicio. Esa conversión es exactamente la dependencia que no debe salir
 * de `infrastructure/`.
 */
@Injectable()
export class CloudinaryStorageAdapter extends StoragePort {
  constructor(private readonly cloudinary: CloudinaryService) {
    super();
  }

  async subir(
    archivo: ArchivoSubible,
    carpeta?: string,
  ): Promise<ArchivoAlmacenado> {
    const resultado = await this.cloudinary.uploadFile(
      this.aMulter(archivo),
      carpeta,
    );

    return { url: resultado.url, publicId: resultado.public_id };
  }

  async subirVarios(
    archivos: ArchivoSubible[],
    carpeta?: string,
  ): Promise<ArchivoAlmacenado[]> {
    const resultados = await this.cloudinary.uploadMultipleFiles(
      archivos.map((a) => this.aMulter(a)),
      carpeta,
    );

    return resultados.map((r) => ({ url: r.url, publicId: r.public_id }));
  }

  async eliminar(publicId: string): Promise<void> {
    await this.cloudinary.deleteFile(publicId);
  }

  async eliminarVarios(publicIds: string[]): Promise<void> {
    await this.cloudinary.deleteMultipleFiles(publicIds);
  }

  /**
   * `CloudinaryService` solo usa `buffer`, `size`, `originalname` y
   * `mimetype`; el resto del tipo de Multer no se toca. El `as` acota la
   * mentira a este único punto en lugar de repartirla por los consumidores.
   */
  private aMulter(archivo: ArchivoSubible): Express.Multer.File {
    return {
      buffer: archivo.contenido,
      size: archivo.tamanoBytes,
      originalname: archivo.nombreOriginal,
      mimetype: archivo.mimeType,
    } as Express.Multer.File;
  }
}
