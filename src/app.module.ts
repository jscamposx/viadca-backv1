import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule, TypeOrmModuleOptions } from '@nestjs/typeorm';
import { CacheModule } from '@nestjs/cache-manager';
import { LoggerModule } from 'nestjs-pino';
import { construirConfigLogger } from './core/logger/logger.config';
import { InfrastructureModule } from './infrastructure/infrastructure.module';
import { ConcurrencyModule } from './common/concurrency/concurrency.module';
import { CacheControlInterceptor } from './common/http-cache/cache-control.interceptor';
import { HealthModule } from './core/health/health.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { validarEnv } from './core/config/env.validation';
import {
  configuracionesRegistradas,
  registrarEnvValidado,
  DatabaseConfig,
} from './core/config';

import { PaquetesModule } from './paquetes/paquetes.module';
import { MayoristasModule } from './mayoristas/mayoristas.module';
import { AuthModule } from './auth/auth.module';
import { NotificacionesModule } from './notificaciones/notificaciones.module';
import { UsuariosModule } from './usuarios/usuarios.module';
import { MediaModule } from './media/media.module';
import { CleanupModule } from './common/cleanup.module';
import { AdminModule } from './admin/admin.module';
import { ContactoModule } from './contacto/contacto.module';
import { PdfModule } from './pdf/pdf.module';
import { ResenasModule } from './resenas/resenas.module';

@Module({
  imports: [
    // Logging estructurado. Va el primero para que los módulos que arrancan
    // después ya puedan registrar con el logger definitivo.
    LoggerModule.forRoot(
      construirConfigLogger(process.env.NODE_ENV === 'production'),
    ),
    // Los topes de concurrencia de las tareas pesadas. Global, y antes de
    // `InfrastructureModule` porque `CloudinaryService` inyecta uno de ellos.
    ConcurrencyModule,
    // Enlaza los puertos de `shared/` con sus adaptadores. Global: va primero
    // para que cualquier módulo pueda inyectar StoragePort/MailerPort/CachePort.
    InfrastructureModule,
    HealthModule,
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        `.env.${process.env.NODE_ENV || 'development'}`,
        '.env.local',
        '.env',
      ],
      // Fail-fast: si falta o está mal una variable obligatoria, la app no
      // arranca y el error dice cuál. El resultado se memoiza y lo reutilizan
      // los namespaces de `core/config`.
      validate: (config) => registrarEnvValidado(validarEnv(config)),
      load: configuracionesRegistradas,
    }),

    // Un único registro: antes estaba duplicado en CleanupModule y en el
    // QueueModule que la Fase 5 retiró.
    ScheduleModule.forRoot(),

    // Única instancia de caché del proyecto. Antes había seis registros
    // (este y cinco locales), que creaban cachés aisladas por módulo: limpiar
    // una no invalidaba las demás.
    CacheModule.register({
      isGlobal: true,
      // En @nestjs/cache-manager v3 el TTL va en MILISEGUNDOS. El valor
      // anterior era `ttl: 300` con el comentario "5 minutos": en realidad
      // caducaba a los 0,3 s, así que la caché no cacheaba nada.
      ttl: 5 * 60 * 1000,
      // Nota: `max` NO existe en cache-manager v7 (el tipo lo acepta porque
      // CacheOptions incluye `Record<string, any>`, y luego se descarta). Para
      // acotar entradas habría que pasar un store Keyv con `lruSize`. Aquí no
      // hace falta: las claves son fijas (`paquetes:publico:simple`,
      // `contacto`, `admin:cleanup:stats` y las rutas de stats), y las de
      // reseñas, una por página, las limita `ResenasService`. El número de
      // entradas está acotado por diseño.
    }),

    ThrottlerModule.forRoot([
      {
        ttl: 60_000, // 60s ventana
        limit: 60, // 60 req/min por IP
      },
      {
        ttl: 10_000, // 10s ventana corta
        limit: 20, // ráfagas cortas
      },
    ]),

    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService): TypeOrmModuleOptions => {
        // Todas las variables ya vienen validadas y tipadas desde
        // `core/config`: aquí no se vuelve a leer `process.env` ni se repiten
        // las comprobaciones de obligatoriedad.
        const db = configService.get<DatabaseConfig>('database')!;

        return {
          type: db.type as 'mysql',
          host: db.host,
          port: db.port,
          username: db.username,
          password: db.password,
          database: db.database,
          // Las entidades las aportan los módulos con
          // `TypeOrmModule.forFeature`, en lugar de mantener a mano una lista
          // que se desincroniza al añadir una entidad nueva.
          autoLoadEntities: true,
          // El esquema se gestiona con migraciones: ver `src/database/`.
          synchronize: false,
          migrationsRun: false,
          logging: db.logging,
          ssl: db.ssl,
          extra: db.ssl ? { ssl: db.ssl } : undefined,
        };
      },
    }),
    PaquetesModule,
    MayoristasModule,
    AuthModule,
    NotificacionesModule,
    UsuariosModule,
    MediaModule,
    CleanupModule,
    AdminModule,
    ContactoModule,
    PdfModule,
    ResenasModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // Pone `Cache-Control` en todo. El defecto es `no-store` y cachear se pide
    // ruta a ruta: ver `politica-cache.ts` para por qué en ese orden y no al
    // revés.
    { provide: APP_INTERCEPTOR, useClass: CacheControlInterceptor },
  ],
})
export class AppModule {}
