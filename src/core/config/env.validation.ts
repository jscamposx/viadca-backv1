import { z } from 'zod';

/**
 * Validación de variables de entorno en el arranque (fail-fast).
 *
 * Antes la configuración se leía con `process.env.X || 'valor por defecto'`
 * repartido por ocho archivos: una variable mal escrita o ausente no se
 * detectaba hasta que fallaba la petición que la usaba, ya en producción.
 *
 * Aquí la app no levanta si falta algo obligatorio, y el mensaje dice
 * exactamente qué variable es.
 */

const booleanDesdeTexto = (porDefecto: boolean) =>
  z
    .string()
    .optional()
    .transform((valor) => (valor === undefined ? porDefecto : valor === 'true'));

const esquemaBase = z.object({
  NODE_ENV: z
    .enum(['development', 'dev', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(3000),

  // Base de datos
  DB_TYPE: z.string().min(1, 'DB_TYPE es obligatorio (p. ej. "mysql")'),
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().positive(),
  DB_USERNAME: z.string().min(1),
  DB_PASSWORD: z.string().optional().default(''),
  DB_DATABASE: z.string().min(1),
  DB_SSL: z.string().optional(),
  DB_SSL_CA: z.string().optional(),
  DB_SSL_REJECT_UNAUTHORIZED: z.string().optional(),
  DB_LOGGING: z.string().optional(),

  // Autenticación
  JWT_SECRET: z.string().min(1, 'JWT_SECRET es obligatorio'),
  // Antes estaba fijo en el código. El valor por defecto es el mismo que había,
  // así que configurarlo no cambia el comportamiento de nadie.
  JWT_EXPIRES_IN: z.string().min(1).default('24h'),

  // Frontend
  FRONTEND_URL: z.string().optional(),
  COOKIE_DOMAIN: z.string().optional(),

  // Cloudinary
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),

  // SMTP
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_SECURE: z.string().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  SMTP_FROM_NAME: z.string().optional(),
  SMTP_FROM_EMAIL: z.string().optional(),

  // Reseñas de Google. Opcionales también en producción: sin ellas no se
  // sincroniza, pero el resto de la aplicación no depende de esto y arranca.
  GOOGLE_PLACES_API_KEY: z.string().trim().optional(),
  GOOGLE_PLACE_ID: z.string().trim().optional(),

  // Limpieza programada
  CLEANUP_RETENTION_DAYS: z.coerce.number().int().positive().default(14),
  CLEANUP_HOUR: z.coerce.number().int().min(0).max(23).default(2),
  CLEANUP_MINUTE: z.coerce.number().int().min(0).max(59).default(0),
  CLEANUP_AUTO_HARD_DELETE: booleanDesdeTexto(true),
  CLEANUP_AUTO_IMAGE_CLEANUP: booleanDesdeTexto(true),
  CLEANUP_DETAILED_LOGS: booleanDesdeTexto(false),
});

/**
 * Requisitos adicionales que solo aplican en producción. En desarrollo se
 * permite arrancar sin Cloudinary ni SMTP para no bloquear el trabajo local.
 */
const esquema = esquemaBase.superRefine((env, ctx) => {
  if (env.NODE_ENV !== 'production') return;

  const obligatoriasEnProduccion: (keyof typeof env)[] = [
    'FRONTEND_URL',
    'CLOUDINARY_CLOUD_NAME',
    'CLOUDINARY_API_KEY',
    'CLOUDINARY_API_SECRET',
    'SMTP_HOST',
    'SMTP_USER',
    'SMTP_PASS',
    'SMTP_FROM',
  ];

  for (const clave of obligatoriasEnProduccion) {
    if (!env[clave]) {
      ctx.addIssue({
        code: 'custom',
        path: [clave as string],
        message: `${clave} es obligatoria en producción`,
      });
    }
  }

  if (env.JWT_SECRET.length < 32) {
    ctx.addIssue({
      code: 'custom',
      path: ['JWT_SECRET'],
      message: 'JWT_SECRET debe tener al menos 32 caracteres en producción',
    });
  }

  if (env.DB_PASSWORD.trim() === '') {
    ctx.addIssue({
      code: 'custom',
      path: ['DB_PASSWORD'],
      message: 'DB_PASSWORD no puede estar vacía en producción',
    });
  }
});

export type EnvValidado = z.infer<typeof esquema>;

export function validarEnv(config: Record<string, unknown>): EnvValidado {
  const resultado = esquema.safeParse(config);

  if (!resultado.success) {
    const detalles = resultado.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(raíz)'}: ${issue.message}`)
      .join('\n');

    throw new Error(
      `❌ Configuración de entorno inválida:\n${detalles}\n\nRevisa tu archivo .env (ver .env.example).`,
    );
  }

  return resultado.data;
}
