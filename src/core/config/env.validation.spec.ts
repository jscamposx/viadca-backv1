import { validarEnv } from './env.validation';

const baseValida = {
  DB_TYPE: 'mysql',
  DB_HOST: 'localhost',
  DB_PORT: '3306',
  DB_USERNAME: 'viadca',
  DB_DATABASE: 'viadca',
  JWT_SECRET: 'x'.repeat(40),
};

describe('validarEnv', () => {
  it('acepta la configuración mínima de desarrollo', () => {
    const env = validarEnv({ ...baseValida });

    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
  });

  it('convierte los tipos en lugar de dejar strings', () => {
    const env = validarEnv({
      ...baseValida,
      PORT: '8080',
      CLEANUP_HOUR: '4',
      CLEANUP_DETAILED_LOGS: 'true',
    });

    expect(env.PORT).toBe(8080);
    expect(env.CLEANUP_HOUR).toBe(4);
    expect(env.CLEANUP_DETAILED_LOGS).toBe(true);
  });

  it('aplica los valores por defecto de limpieza', () => {
    const env = validarEnv({ ...baseValida });

    expect(env.CLEANUP_HOUR).toBe(2);
    expect(env.CLEANUP_MINUTE).toBe(0);
    expect(env.CLEANUP_RETENTION_DAYS).toBe(14);
    expect(env.CLEANUP_AUTO_HARD_DELETE).toBe(true);
  });

  it.each(['DB_TYPE', 'DB_HOST', 'DB_PORT', 'DB_USERNAME', 'DB_DATABASE', 'JWT_SECRET'])(
    'falla si falta %s',
    (clave) => {
      const env = { ...baseValida };
      delete (env as Record<string, unknown>)[clave];

      expect(() => validarEnv(env)).toThrow(new RegExp(clave));
    },
  );

  it('rechaza una hora de limpieza fuera de rango', () => {
    expect(() => validarEnv({ ...baseValida, CLEANUP_HOUR: '25' })).toThrow(
      /CLEANUP_HOUR/,
    );
  });

  describe('en producción', () => {
    const baseProduccion = {
      ...baseValida,
      NODE_ENV: 'production',
      DB_PASSWORD: 'secreta',
      FRONTEND_URL: 'https://viadca.app',
      CLOUDINARY_CLOUD_NAME: 'viadca',
      CLOUDINARY_API_KEY: 'key',
      CLOUDINARY_API_SECRET: 'secret',
      SMTP_HOST: 'smtp.example.com',
      SMTP_USER: 'user',
      SMTP_PASS: 'pass',
      SMTP_FROM: 'no-reply@viadca.app',
    };

    it('acepta una configuración completa', () => {
      expect(() => validarEnv({ ...baseProduccion })).not.toThrow();
    });

    it('exige un JWT_SECRET de al menos 32 caracteres', () => {
      expect(() =>
        validarEnv({ ...baseProduccion, JWT_SECRET: 'corto' }),
      ).toThrow(/JWT_SECRET/);
    });

    it('exige DB_PASSWORD no vacía', () => {
      expect(() => validarEnv({ ...baseProduccion, DB_PASSWORD: '  ' })).toThrow(
        /DB_PASSWORD/,
      );
    });

    it.each([
      'FRONTEND_URL',
      'CLOUDINARY_API_KEY',
      'SMTP_HOST',
      'SMTP_FROM',
    ])('exige %s', (clave) => {
      const env = { ...baseProduccion };
      delete (env as Record<string, unknown>)[clave];

      expect(() => validarEnv(env)).toThrow(new RegExp(clave));
    });
  });
});
