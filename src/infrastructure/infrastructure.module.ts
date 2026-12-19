import { Global, Module } from '@nestjs/common';
import { StoragePort } from '../shared/ports/storage.port';
import { MailerPort } from '../shared/ports/mailer.port';
import { CachePort } from '../shared/ports/cache.port';
import { CloudinaryStorageAdapter } from './storage/cloudinary-storage.adapter';
import { CloudinaryProvider } from './storage/cloudinary.config';
import { CloudinaryService } from './storage/cloudinary.service';
import { NodemailerMailerAdapter } from './mail/nodemailer-mailer.adapter';
import { CacheManagerAdapter } from './cache/cache-manager.adapter';

/**
 * Enlaza cada puerto de `shared/` con su adaptador concreto.
 *
 * **Este es el único módulo que sabe qué tecnología hay detrás de cada puerto.**
 * Cambiar Cloudinary por S3, o Nodemailer por un proveedor HTTP, se hace
 * cambiando una línea aquí; ningún consumidor se entera.
 *
 * Es `@Global` a propósito: son tres capacidades transversales que usan casi
 * todos los módulos, y declararlas en cada uno solo añadiría ruido. El resto de
 * módulos **no** debe ser global.
 */
@Global()
@Module({
  providers: [
    // Internos: nadie fuera de este módulo los inyecta, y por eso no se
    // exportan. El resto de la aplicación pide `StoragePort`.
    CloudinaryProvider,
    CloudinaryService,
    { provide: StoragePort, useClass: CloudinaryStorageAdapter },
    { provide: MailerPort, useClass: NodemailerMailerAdapter },
    { provide: CachePort, useClass: CacheManagerAdapter },
  ],
  exports: [StoragePort, MailerPort, CachePort],
})
export class InfrastructureModule {}
