import { NestFactory, Reflector } from '@nestjs/core';
import { AppModule } from './app.module';
import * as compression from 'compression';
import {
  ValidationPipe,
  ClassSerializerInterceptor,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { json, urlencoded } from 'express';
import * as cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { ConfigService } from '@nestjs/config';
import { Logger as PinoLogger } from 'nestjs-pino';
import { AppConfig } from './core/config';

const logger = new Logger('Bootstrap');

async function bootstrap() {
  // `bufferLogs` retiene los mensajes del arranque hasta que Pino está listo,
  // en vez de emitirlos con el logger por defecto y perder el formato.
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  // A partir de aquí todo el logging de Nest pasa por Pino: una sola salida
  // estructurada en lugar de dos formatos conviviendo.
  app.useLogger(app.get(PinoLogger));
  app.flushLogs();

  // La configuración ya está validada por `core/config`: si FRONTEND_URL falta
  // en producción, la app no ha llegado hasta aquí.
  const appConfig = app.get(ConfigService).get<AppConfig>('app')!;

  // 🔒 Seguridad: Helmet.js - Cabeceras HTTP seguras
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'https://res.cloudinary.com'],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          connectSrc: ["'self'"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          mediaSrc: ["'self'"],
          frameSrc: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false, // Permite embeds de Cloudinary
    }),
  );

  // Las imágenes viajan como URL (máx. 2000 caracteres en CreateImagenDto), no
  // como base64, así que 2mb cubre de sobra el cuerpo JSON más grande que
  // produce el panel. Un límite de 200mb era un vector de DoS por memoria.
  app.use(json({ limit: '2mb' }));
  app.use(urlencoded({ limit: '2mb', extended: true }));

  app.getHttpAdapter().getInstance().set('trust proxy', true);

  const allowedOrigins = appConfig.allowedOrigins;

  // Whitelist explícita. Antes era `origin: true`, que reflejaba cualquier
  // origen con `credentials: true`: cualquier sitio podía hacer peticiones
  // autenticadas con la cookie de sesión de la víctima.
  app.enableCors({
    origin: (origin, callback) => {
      // Sin cabecera Origin: peticiones del mismo servidor, curl, health checks.
      if (!origin) return callback(null, true);

      if (allowedOrigins.includes(origin.replace(/\/$/, ''))) {
        return callback(null, true);
      }

      // Se deniega sin lanzar error: el navegador bloquea la respuesta por
      // ausencia de cabeceras CORS, y el servidor no devuelve un 500 por cada
      // preflight ajeno.
      logger.warn(`Origen bloqueado por CORS: ${origin}`);
      return callback(null, false);
    },
    credentials: true,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    allowedHeaders: 'Content-Type, Accept, Authorization, X-Requested-With',
  });

  app.use(cookieParser());

  // ValidationPipe global.
  app.useGlobalPipes(
    new ValidationPipe({
      // Descarta las propiedades que el DTO no declara. Antes estaba en
      // `false` porque `PaginationDto` tenía `[key: string]: any` y aceptaba
      // cualquier filtro; ahora cada recurso declara los suyos
      // (`PaquetesQueryDto`, `MayoristasQueryDto`), así que activarlo ya no
      // rompe el filtrado del panel de administración.
      whitelist: true,
      // En `false` a propósito: una propiedad desconocida se descarta en
      // silencio en vez de devolver 400. Ponerlo en `true` haría fallar
      // cualquier petición con un parámetro de más (un `_t=123` para romper
      // caché, un `utm_*`), y eso sí sería un cambio incompatible para el
      // frontend. La lista blanca de cada servicio sigue lanzando 400 para los
      // filtros que sí llegan y no reconoce.
      forbidNonWhitelisted: false,
      transform: true, // Transforma los tipos automáticamente
      transformOptions: {
        enableImplicitConversion: true, // Convierte tipos automáticamente
        excludeExtraneousValues: false,
      },
      enableDebugMessages: false,
      disableErrorMessages: false,
      // Se conserva la forma de la respuesta que ya consume el frontend; lo que
      // se elimina es el volcado del payload rechazado a stdout.
      exceptionFactory: (errors) =>
        new BadRequestException({
          message: errors,
          error: 'Bad Request',
          statusCode: 400,
        }),
    }),
  );

  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));

  app.use(compression());

  const port = appConfig.port;
  await app.listen(port);

  logger.log(`Aplicación escuchando en el puerto ${port}`);
  logger.log(`Orígenes permitidos por CORS: ${allowedOrigins.length}`);
}

bootstrap().catch((err) => {
  logger.error('Fallo al iniciar la aplicación', err?.stack ?? err);
  process.exit(1);
});