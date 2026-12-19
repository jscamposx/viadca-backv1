import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { UploadController } from './upload.controller';

/**
 * Endpoints HTTP de subida de imágenes.
 *
 * Es lo que queda de `CloudinaryModule` una vez partido: aquí solo hay
 * presentación. La integración con el SDK se fue a
 * `infrastructure/storage/`, y `StoragePort` llega desde
 * `InfrastructureModule`, que es global.
 *
 * Esa separación es la que permite que la regla de fronteras del linter deje de
 * excluir esta carpeta: ya no hay ningún `import 'cloudinary'` fuera de
 * `infrastructure/`.
 */
@Module({
  imports: [AuthModule],
  controllers: [UploadController],
})
export class MediaModule {}
