import { randomUUID } from 'node:crypto';
import type { Params } from 'nestjs-pino';
import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Configuración de logging estructurado (Pino).
 *
 * Sustituye al `Logger` de Nest, que escribe texto plano pensado para leerse en
 * una terminal. En JSON los logs se pueden filtrar y agregar, que es lo que
 * hace falta para diagnosticar algo en producción.
 *
 * Lo importante de este archivo no es el formato, sino **qué no se escribe**.
 */

/**
 * Campos que nunca deben aparecer en un log.
 *
 * No es una lista de buenas intenciones: la Fase 0 encontró volcados reales de
 * cuerpos de petición y de cabeceras con el token. La redacción ocurre dentro
 * de Pino, así que da igual que alguien registre el objeto entero por descuido.
 */
const CAMPOS_REDACTADOS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["set-cookie"]',
  'res.headers["set-cookie"]',
  'req.body.password',
  'req.body.contrasena',
  'req.body.contrasenaActual',
  'req.body.nuevaContrasena',
  'req.body.token',
  'req.body.refreshToken',
  '*.password',
  '*.contrasena',
  '*.pass',
  '*.token',
  '*.jwtSecret',
  '*.apiSecret',
];

/** Rutas cuyo log de acceso no aporta nada y solo añade ruido. */
const RUTAS_SILENCIADAS = ['/health', '/health/live', '/health/ready'];

export function construirConfigLogger(esProduccion: boolean): Params {
  return {
    pinoHttp: {
      level: process.env.LOG_LEVEL || (esProduccion ? 'info' : 'debug'),

      // En desarrollo, legible; en producción, JSON de una línea.
      transport: esProduccion
        ? undefined
        : {
            target: 'pino-pretty',
            options: { singleLine: true, translateTime: 'HH:MM:ss' },
          },

      redact: { paths: CAMPOS_REDACTADOS, censor: '[redactado]' },

      // Permite seguir una petición completa entre varias líneas de log. Si el
      // cliente ya envía un id, se respeta: así la traza cruza servicios.
      genReqId: (req: IncomingMessage, res: ServerResponse) => {
        const existente =
          req.headers['x-request-id'] || req.headers['x-correlation-id'];
        const id = (Array.isArray(existente) ? existente[0] : existente) ?? randomUUID();
        res.setHeader('x-request-id', id);
        return id;
      },

      autoLogging: {
        ignore: (req: IncomingMessage) =>
          RUTAS_SILENCIADAS.includes((req.url || '').split('?')[0]),
      },

      // Solo lo necesario para diagnosticar: ni cuerpo, ni cabeceras completas.
      serializers: {
        req: (req: { id: unknown; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          url: req.url,
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },

      customLogLevel: (_req, res, err) => {
        if (err || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
      },
    },
  };
}
