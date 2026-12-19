import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';
import { CloudinaryConfig } from '../../core/config';

export const CloudinaryProvider = {
  provide: 'Cloudinary',
  inject: [ConfigService],
  useFactory: (configService: ConfigService) => {
    // Las credenciales vienen del entorno ya validado: en producción el
    // arranque falla si falta alguna de las tres.
    const config = configService.get<CloudinaryConfig>('cloudinary')!;

    return cloudinary.config({
      cloud_name: config.cloudName,
      api_key: config.apiKey,
      api_secret: config.apiSecret,
      upload_preset: config.uploadPreset,
    });
  },
};
