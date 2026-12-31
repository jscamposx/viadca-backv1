import { registerAs } from '@nestjs/config';
import { EnvValidado, validarEnv } from './env.validation';
import { buildSslOptions } from '../../database/db-ssl.util';

/**
 * Entorno validado, memoizado.
 *
 * `ConfigModule.forRoot({ validate })` ya ejecuta la validación en el arranque;
 * esto guarda el resultado para que los namespaces no repitan ni el parseo ni
 * las conversiones de tipo. Si por orden de inicialización alguien lo pide
 * antes, se valida aquí mismo: en cualquier caso se valida una sola vez.
 */
let envMemoizado: EnvValidado | undefined;

export function registrarEnvValidado(env: EnvValidado): EnvValidado {
  envMemoizado = env;
  return env;
}

export function getEnv(): EnvValidado {
  if (!envMemoizado) {
    envMemoizado = validarEnv(process.env);
  }

  return envMemoizado;
}

export const appConfig = registerAs('app', () => {
  const env = getEnv();

  /** Orígenes permitidos por CORS, ya separados y normalizados. */
  const allowedOrigins = (env.FRONTEND_URL ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean);

  return {
    nodeEnv: env.NODE_ENV,
    isProduction: env.NODE_ENV === 'production',
    port: env.PORT,
    allowedOrigins,
    /**
     * Origen con el que se construyen los enlaces que se envían por correo.
     * Es el PRIMERO de la lista: desde que `FRONTEND_URL` admite varios
     * orígenes separados por comas, usar el valor crudo generaría enlaces como
     * `https://a.com,https://b.com/verificar-correo`.
     */
    primaryOrigin: allowedOrigins[0],
    frontendUrl: env.FRONTEND_URL,
    cookieDomain: env.COOKIE_DOMAIN,
  };
});

export const databaseConfig = registerAs('database', () => {
  const env = getEnv();

  const ssl = buildSslOptions({
    DB_SSL: env.DB_SSL,
    DB_SSL_CA: env.DB_SSL_CA,
    DB_SSL_REJECT_UNAUTHORIZED: env.DB_SSL_REJECT_UNAUTHORIZED,
  });

  return {
    type: env.DB_TYPE,
    host: env.DB_HOST,
    port: env.DB_PORT,
    username: env.DB_USERNAME,
    password: env.DB_PASSWORD,
    database: env.DB_DATABASE,
    logging: env.DB_LOGGING === 'true',
    ssl,
  };
});

export const authConfig = registerAs('auth', () => {
  const env = getEnv();

  return {
    jwtSecret: env.JWT_SECRET,
    jwtExpiresIn: env.JWT_EXPIRES_IN,
    saltRounds: 12,
  };
});

export const cloudinaryConfig = registerAs('cloudinary', () => {
  const env = getEnv();

  return {
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    apiKey: env.CLOUDINARY_API_KEY,
    apiSecret: env.CLOUDINARY_API_SECRET,
    uploadPreset: 'viadca',
  };
});

export const mailConfig = registerAs('mail', () => {
  const env = getEnv();

  return {
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE === 'true',
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
    from: env.SMTP_FROM,
    fromName: env.SMTP_FROM_NAME,
    fromEmail: env.SMTP_FROM_EMAIL,
  };
});

export const cleanupConfig = registerAs('cleanup', () => {
  const env = getEnv();

  return {
    retentionDays: env.CLEANUP_RETENTION_DAYS,
    cleanupHour: env.CLEANUP_HOUR,
    cleanupMinute: env.CLEANUP_MINUTE,
    enableAutoHardDelete: env.CLEANUP_AUTO_HARD_DELETE,
    enableAutoImageCleanup: env.CLEANUP_AUTO_IMAGE_CLEANUP,
    enableDetailedLogs: env.CLEANUP_DETAILED_LOGS,
  };
});

export const resenasConfig = registerAs('resenas', () => {
  const env = getEnv();

  return {
    apiKey: env.GOOGLE_PLACES_API_KEY,
    placeId: env.GOOGLE_PLACE_ID,
    /** Hacen falta las dos, y vacías (como en `.env.example`) no cuentan. */
    configurado: Boolean(env.GOOGLE_PLACES_API_KEY && env.GOOGLE_PLACE_ID),
  };
});

export const configuracionesRegistradas = [
  appConfig,
  databaseConfig,
  authConfig,
  cloudinaryConfig,
  mailConfig,
  cleanupConfig,
  resenasConfig,
];

export type AppConfig = ReturnType<typeof appConfig>;
export type DatabaseConfig = ReturnType<typeof databaseConfig>;
export type AuthConfig = ReturnType<typeof authConfig>;
export type CloudinaryConfig = ReturnType<typeof cloudinaryConfig>;
export type MailConfig = ReturnType<typeof mailConfig>;
export type CleanupConfig = ReturnType<typeof cleanupConfig>;
export type ResenasConfig = ReturnType<typeof resenasConfig>;
