import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule, TypeOrmModuleOptions } from '@nestjs/typeorm';
import { CacheModule } from '@nestjs/cache-manager';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { QueueInterceptor } from './common/interceptors/queue.interceptor';
import { QueueModule } from './common/queue.module';

import { Usuario } from './entities/usuario.entity';
import { Paquete } from './paquetes/entidades/paquete.entity';
import { Itinerario } from './entities/itinerario.entity';
import { Hotel } from './entities/hotel.entity';
import { Destino } from './entities/destino.entity';
import { Imagen } from './entities/imagen.entity';
import { Mayoristas } from './entities/mayoristas.entity';
import { Contacto } from './entities/contacto.entity';
import { QueueTaskHistory } from './entities/queue-task-history.entity';

import { PaquetesModule } from './paquetes/paquetes.module';
import { MayoristasModule } from './mayoristas/mayoristas.module';
import { UsuariosModule } from './usuarios/usuarios.module';
import { CloudinaryModule } from './cloudinary/cloudinary.module';
import { CleanupModule } from './common/cleanup.module';
import { AdminModule } from './admin/admin.module';
import { ContactoModule } from './contacto/contacto.module';
import { PdfModule } from './pdf/pdf.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        `.env.${process.env.NODE_ENV || 'development'}`,
        '.env.local',
        '.env',
      ],
    }),

    CacheModule.register({
      isGlobal: true,
      ttl: 300, // 5 minutos por defecto
      max: 1000, // máximo 1000 items en caché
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
        const isProd = configService.get<string>('NODE_ENV') === 'production';

        // Sincronización desactivada de momento: el esquema se gestiona con migraciones.
        // Para reactivarla temporalmente en desarrollo, cambiar a:
        // const synchronize = !isProd && configService.get<string>('DB_SYNCHRONIZE') === 'true';
        const synchronize = false;
        const logging = configService.get<string>('DB_LOGGING') === 'true';

        console.log(`🔧 TypeORM: synchronize=${synchronize} (desactivado)`);

        const type = configService.get<string>('DB_TYPE') as any;
        if (!type) {
          throw new Error('❌ DB_TYPE no está configurado en variables de entorno');
        }

        // Helper para enmascarar password
        const mask = (val?: string | null) => {
          if (!val) return undefined;
          if (val.length <= 4) return '****';
          return `${val.substring(0, 2)}***${val.substring(val.length - 2)}`;
        };

        // Cuenta los delimitadores PEM. Un bundle puede traer varios certificados,
        // así que cada "-----BEGIN ... CERTIFICATE-----" debe tener su "-----END ...-----".
        const countPemMarkers = (pem: string, marker: 'BEGIN' | 'END') =>
          (pem.match(new RegExp(`-----${marker} [A-Z ]*CERTIFICATE-----`, 'g')) ?? [])
            .length;

        // El certificado CA viaja dentro de la variable DB_SSL_CA (no se lee de disco).
        // Acepta: PEM multilínea, PEM en una sola línea con \n escapados, o el PEM en base64.
        const parseSslCa = (value?: string): string | undefined => {
          const raw = value?.trim();
          if (!raw) return undefined;

          const pem = raw.includes('-----BEGIN')
            ? raw.replace(/\\n/g, '\n')
            : Buffer.from(raw, 'base64').toString('utf8');

          const begins = countPemMarkers(pem, 'BEGIN');
          const ends = countPemMarkers(pem, 'END');

          if (begins === 0 && ends === 0) {
            throw new Error(
              '❌ DB_SSL_CA no contiene un certificado PEM (ni texto PEM ni PEM en base64). Pega el contenido completo del archivo .pem.',
            );
          }

          // Pegado incompleto: falta el cierre o el encabezado de algún bloque.
          if (begins !== ends) {
            throw new Error(
              `❌ DB_SSL_CA está incompleto: ${begins} línea(s) "-----BEGIN CERTIFICATE-----" y ${ends} "-----END CERTIFICATE-----". Copia el .pem completo, incluidas ambas líneas de cada certificado.`,
            );
          }

          // El cierre debe ir después de la apertura.
          if (pem.lastIndexOf('-----END') < pem.indexOf('-----BEGIN')) {
            throw new Error(
              '❌ DB_SSL_CA tiene los delimitadores PEM en orden inválido: "-----END CERTIFICATE-----" aparece antes de "-----BEGIN CERTIFICATE-----".',
            );
          }

          return pem;
        };

        const sslCa = parseSslCa(configService.get<string>('DB_SSL_CA'));
        // Basta con subir el CA para que TLS quede activo; DB_SSL=true sigue funcionando.
        const sslEnabled =
          configService.get<string>('DB_SSL') === 'true' || Boolean(sslCa);
        const rejectUnauthorizedEnv = configService.get<string>(
          'DB_SSL_REJECT_UNAUTHORIZED',
        );
        const rejectUnauthorized =
          rejectUnauthorizedEnv !== undefined && rejectUnauthorizedEnv !== ''
            ? rejectUnauthorizedEnv === 'true'
            : Boolean(sslCa);
        const sslOptions = sslEnabled
          ? {
            ...(sslCa ? { ca: sslCa } : {}),
            rejectUnauthorized,
          }
          : undefined;

        const rawDbEnvLog = {
          NODE_ENV: configService.get<string>('NODE_ENV'),
          DB_TYPE: configService.get<string>('DB_TYPE'),
          DB_HOST: configService.get<string>('DB_HOST'),
          DB_PORT: configService.get<string>('DB_PORT'),
          DB_USERNAME: configService.get<string>('DB_USERNAME'),
          DB_PASSWORD: mask(configService.get<string>('DB_PASSWORD')),
          DB_DATABASE: configService.get<string>('DB_DATABASE'),
          DB_SSL: configService.get<string>('DB_SSL'),
          DB_SSL_CA: sslCa
            ? `presente (${countPemMarkers(sslCa, 'BEGIN')} cert(s), ${sslCa.length} chars)`
            : undefined,
          DB_SSL_REJECT_UNAUTHORIZED: rejectUnauthorized,
          DB_LOGGING: configService.get<string>('DB_LOGGING'),
        };

        console.log('🧪 Variables de entorno (DB) detectadas:', rawDbEnvLog);

        // Validar variables de entorno críticas
        const dbHost = configService.get<string>('DB_HOST');
        const dbPort = configService.get<string>('DB_PORT');
        const dbUsername = configService.get<string>('DB_USERNAME');
        const dbPassword = configService.get<string>('DB_PASSWORD') ?? ''; // Permitir vacío en desarrollo
        const dbDatabase = configService.get<string>('DB_DATABASE');

        // Validar campos obligatorios
        if (!dbHost || !dbPort || !dbUsername || !dbDatabase) {
          throw new Error('❌ Variables de entorno de base de datos incompletas. Verifica DB_HOST, DB_PORT, DB_USERNAME, DB_DATABASE');
        }

        // En producción, DB_PASSWORD no puede estar vacía
        if (isProd && dbPassword.trim() === '') {
          throw new Error('❌ DB_PASSWORD es requerida en producción y no puede estar vacía');
        }

        const baseConfig: TypeOrmModuleOptions = {
          type,
          host: dbHost,
          port: parseInt(dbPort, 10),
          username: dbUsername,
          password: dbPassword,
          database: dbDatabase,
          entities: [
            Usuario,
            Paquete,
            Itinerario,
            Hotel,
            Destino,
            Imagen,
            Mayoristas,
            Contacto,
            QueueTaskHistory,
          ],
          synchronize,
          logging,
          ssl: sslOptions,
          extra: sslOptions ? { ssl: sslOptions } : undefined,
        };

        console.log('🔌 DB Config:', {
          type: baseConfig.type,
          host: baseConfig.host,
          port: baseConfig.port,
          database: baseConfig.database,
          username: baseConfig.username,
          synchronize: baseConfig.synchronize,
          logging: baseConfig.logging,
          ssl: sslEnabled,
          sslCa: Boolean(sslCa),
          rejectUnauthorized: sslEnabled ? rejectUnauthorized : undefined,
          NODE_ENV: process.env.NODE_ENV,
        });

        return baseConfig;
      },
    }),
    PaquetesModule,
    MayoristasModule,
    UsuariosModule,
    CloudinaryModule,
    CleanupModule,
    AdminModule,
    ContactoModule,
    QueueModule,
    PdfModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_INTERCEPTOR, useClass: QueueInterceptor },
  ],
})
export class AppModule { }
