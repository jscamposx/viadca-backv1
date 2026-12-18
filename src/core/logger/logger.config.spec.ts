import { construirConfigLogger } from './logger.config';

/**
 * Lo que se prueba aquí no es el formato de los logs, sino **qué no se escribe**.
 *
 * La Fase 0 encontró volcados reales de cuerpos de petición y de cabeceras con
 * el token. La redacción es la red que evita que vuelva a pasar aunque alguien
 * registre un objeto entero por descuido, así que merece pruebas.
 */
describe('construirConfigLogger', () => {
  const configDe = (produccion: boolean) => {
    const { pinoHttp } = construirConfigLogger(produccion) as any;
    return pinoHttp;
  };

  describe('redacción de datos sensibles', () => {
    const rutas: string[] = configDe(true).redact.paths;

    it.each([
      'req.headers.authorization',
      'req.headers.cookie',
      'req.body.password',
      'req.body.token',
    ])('redacta %s', (ruta) => {
      expect(rutas).toContain(ruta);
    });

    it.each(['*.password', '*.token', '*.pass', '*.jwtSecret'])(
      'redacta %s en cualquier nivel',
      (patron) => {
        expect(rutas).toContain(patron);
      },
    );

    it('usa un censor explícito en vez de borrar la clave', () => {
      // Dejar la clave con `[redactado]` indica que el campo existía, que es
      // información útil al diagnosticar; borrarla lo oculta.
      expect(configDe(true).redact.censor).toBe('[redactado]');
    });
  });

  describe('identificador de petición', () => {
    const generar = (headers: Record<string, unknown>) => {
      const cabeceras: Record<string, unknown> = {};
      const res = { setHeader: (k: string, v: unknown) => (cabeceras[k] = v) };
      const id = configDe(true).genReqId({ headers } as any, res as any);
      return { id, cabeceras };
    };

    it('respeta el x-request-id que ya trae el cliente', () => {
      const { id } = generar({ 'x-request-id': 'abc-123' });
      expect(id).toBe('abc-123');
    });

    it('acepta tambien x-correlation-id', () => {
      const { id } = generar({ 'x-correlation-id': 'corr-9' });
      expect(id).toBe('corr-9');
    });

    it('genera uno cuando no viene ninguno', () => {
      const { id } = generar({});
      expect(id).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('lo devuelve en la respuesta para que el cliente pueda citarlo', () => {
      const { id, cabeceras } = generar({});
      expect(cabeceras['x-request-id']).toBe(id);
    });
  });

  describe('ruido', () => {
    const ignorar = (url: string) =>
      configDe(true).autoLogging.ignore({ url } as any);

    it.each(['/health', '/health/live', '/health/ready'])(
      'no registra el acceso a %s',
      (url) => {
        expect(ignorar(url)).toBe(true);
      },
    );

    it('ignora health aunque lleve query string', () => {
      expect(ignorar('/health/ready?verbose=1')).toBe(true);
    });

    it('sí registra las rutas normales', () => {
      expect(ignorar('/paquetes')).toBe(false);
    });
  });

  describe('formato segun el entorno', () => {
    it('en produccion emite JSON, sin pino-pretty', () => {
      // pino-pretty es una devDependency: referenciarlo en produccion haría
      // fallar el arranque con las dependencias instaladas en modo producción.
      expect(configDe(true).transport).toBeUndefined();
    });

    it('en desarrollo usa pino-pretty', () => {
      expect(configDe(false).transport?.target).toBe('pino-pretty');
    });

    it('baja el nivel por defecto en desarrollo', () => {
      const anterior = process.env.LOG_LEVEL;
      delete process.env.LOG_LEVEL;

      expect(configDe(true).level).toBe('info');
      expect(configDe(false).level).toBe('debug');

      if (anterior !== undefined) process.env.LOG_LEVEL = anterior;
    });
  });

  describe('niveles por codigo de respuesta', () => {
    const nivel = (statusCode: number, err: Error | null = null) =>
      configDe(true).customLogLevel({} as any, { statusCode } as any, err as any);

    it('5xx es error', () => expect(nivel(500)).toBe('error'));
    it('4xx es warn', () => expect(nivel(404)).toBe('warn'));
    it('2xx es info', () => expect(nivel(200)).toBe('info'));
    it('un error con 200 sigue siendo error', () =>
      expect(nivel(200, new Error('x'))).toBe('error'));
  });
});
