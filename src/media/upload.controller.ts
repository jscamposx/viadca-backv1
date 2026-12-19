import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Param,
  Post,
  UploadedFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { AdminGuard } from '../auth/guards/admin.guard';
import {
  ArchivoAlmacenado,
  ArchivoSubible,
  StoragePort,
} from '@shared/ports/storage.port';

/**
 * Subida y borrado de imágenes desde el panel de administración.
 *
 * Depende de `StoragePort`, no de Cloudinary. Aquí es donde se traduce el
 * `Express.Multer.File` que llega por HTTP al archivo neutro que entiende el
 * puerto: Multer **es** un detalle de HTTP, así que convertirlo es trabajo del
 * controlador y de nadie más.
 */
@Controller('admin/upload')
export class UploadController {
  constructor(private readonly storage: StoragePort) {}

  @Post('image')
  @UseGuards(AdminGuard)
  @UseInterceptors(FileInterceptor('file'))
  async uploadImage(
    @UploadedFile() file: Express.Multer.File,
    @Body('folder') folder?: string,
  ) {
    if (!file) {
      throw new BadRequestException('No se ha proporcionado ningún archivo');
    }

    const result = await this.storage.subir(this.aArchivoSubible(file), folder);

    return {
      message: 'Imagen subida exitosamente a Cloudinary',
      data: this.aRespuesta(result),
    };
  }

  @Post('images')
  @UseGuards(AdminGuard)
  @UseInterceptors(FilesInterceptor('files', 10))
  async uploadMultipleImages(
    @UploadedFiles() files: Express.Multer.File[],
    @Body('folder') folder?: string,
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestException('No se han proporcionado archivos');
    }

    const results = await this.storage.subirVarios(
      files.map((f) => this.aArchivoSubible(f)),
      folder,
    );

    return {
      message: 'Imágenes subidas exitosamente a Cloudinary',
      data: results.map((result) => this.aRespuesta(result)),
    };
  }

  @Delete('image/:publicId')
  @UseGuards(AdminGuard)
  async deleteImage(@Param('publicId') publicId: string) {
    await this.storage.eliminar(decodeURIComponent(publicId));

    return {
      message: 'Imagen eliminada exitosamente',
    };
  }

  private aArchivoSubible(file: Express.Multer.File): ArchivoSubible {
    return {
      contenido: file.buffer,
      nombreOriginal: file.originalname,
      mimeType: file.mimetype,
      tamanoBytes: file.size,
    };
  }

  /**
   * El puerto devuelve `publicId`, pero la respuesta que ya consume el frontend
   * lleva `public_id`. Se mapea a mano a propósito: hacer `...result` aquí
   * renombraría ese campo en la respuesta y rompería al cliente sin que
   * ninguna prueba ni el compilador dijeran nada.
   */
  private aRespuesta(archivo: ArchivoAlmacenado) {
    return {
      url: archivo.url,
      public_id: archivo.publicId,
      upload_preset: 'viadca',
      tipo: 'cloudinary',
    };
  }
}
