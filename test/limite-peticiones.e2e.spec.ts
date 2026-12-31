import 'reflect-metadata';
import { Agent } from 'node:http';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { AppController } from '../src/app.controller';
import { AppService } from '../src/app.service';
import { TokenService } from '../src/auth/token.service';
import { LimitePeticionesModule } from '../src/common/limite-peticiones/limite-peticiones.module';
import { appConfig, registrarEnvValidado } from '../src/core/config';
import { validarEnv } from '../src/core/config/env.validation';
import { UsuariosController } from '../src/usuarios/usuarios.controller';
import { UsuariosService } from '../src/usuarios/usuarios.service';

// Usa `@nestjs/terminus`, que solo se publica como ESM y jest no lo carga.
jest.mock('../src/core/health/health.module', () => ({
  HealthModule: class {},
}));

const ENTORNO = {
  NODE_ENV: 'test',
  DB_TYPE: 'mysql',
  DB_HOST: 'localhost',
  DB_PORT: '3306',
  DB_USERNAME: 'x',
  DB_DATABASE: 'x',
  JWT_SECRET: 'x',
};

/** Lo que contesta el login a seis intentos con la contraseña equivocada. */
const CORTA_EL_SEXTO = [401, 401, 401, 401, 401, 429];
const PASAN_TODOS = [401, 401, 401, 401, 401, 401];

/**
 * El límite de peticiones en un Nest de verdad: su módulo, la configuración y
 * los controladores reales. Solo es falso lo que hay detrás del controlador.
 */
describe('Límite de peticiones', () => {
  let app: NestExpressApplication;

  async function levantar(entorno: Record<string, string> = {}) {
    registrarEnvValidado(validarEnv({ ...ENTORNO, ...entorno }));

    const modulo = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [appConfig],
        }),
        LimitePeticionesModule,
      ],
      controllers: [AppController, UsuariosController],
      providers: [
        AppService,
        { provide: TokenService, useValue: {} },
        {
          provide: UsuariosService,
          useValue: {
            login: () => {
              throw new UnauthorizedException();
            },
          },
        },
      ],
    }).compile();

    app = modulo.createNestApplication<NestExpressApplication>();
    // Lo que hacía `main.ts`: el límite no debe depender de esto.
    app.set('trust proxy', true);
    await app.init();
  }

  beforeEach(() => levantar());
  afterEach(() => app.close());

  const servidor = () => request(app.getHttpServer());

  async function seisIntentos(
    cabeceras: (n: number) => Record<string, string>,
  ) {
    const estados: number[] = [];

    for (let n = 1; n <= 6; n++) {
      const { status } = await servidor()
        .post('/usuarios/login')
        .set(cabeceras(n))
        .send({ usuario: 'alguien', contrasena: 'equivocada' });
      estados.push(status);
    }

    return estados;
  }

  it('el login admite los cinco intentos por minuto que declara', async () => {
    const estados = await seisIntentos(() => ({
      'do-connecting-ip': '203.0.113.7',
    }));

    expect(estados).toEqual(CORTA_EL_SEXTO);
  });

  it.each([
    ['IPv4', (n: number) => `203.0.113.${n}`],
    ['IPv6', (n: number) => `2001:db8:0:${n}00::1`],
  ])('cada cliente %s tiene su propia cuenta', async (_, ip) => {
    const estados = await seisIntentos((n) => ({ 'do-connecting-ip': ip(n) }));

    expect(estados).toEqual(PASAN_TODOS);
  });

  it.each([
    [
      'inventarse `X-Forwarded-For`',
      (n: number) => ({
        'x-forwarded-for': `198.51.100.${n}, 203.0.113.7, 172.70.0.1`,
        'do-connecting-ip': '203.0.113.7',
      }),
    ],
    [
      'inventarse las cabeceras de otras plataformas',
      (n: number) => ({
        'x-forwarded-for': `198.51.100.${n}`,
        'x-real-ip': `198.51.100.${n}`,
        'cf-connecting-ip': `198.51.100.${n}`,
        'user-agent': `navegador ${n}`,
      }),
    ],
    [
      'colar un valor delante del de la plataforma',
      (n: number) => ({ 'do-connecting-ip': `198.51.100.${n}, 203.0.113.7` }),
    ],
    [
      'colar un valor detrás del de la plataforma',
      (n: number) => ({ 'do-connecting-ip': `203.0.113.7, 198.51.100.${n}` }),
    ],
    [
      'recorrer el bloque /56 de una casa con IPv6',
      (n: number) => ({ 'do-connecting-ip': `2001:db8:0:10${n}::1` }),
    ],
  ])('%s no da más intentos', async (_, cabeceras) => {
    expect(await seisIntentos(cabeceras)).toEqual(CORTA_EL_SEXTO);
  });

  it('sin la cabecera de la plataforma, cuenta por la dirección de la conexión', async () => {
    const desde = (localAddress: string) =>
      servidor().get('/').agent(new Agent({ localAddress }));

    await desde('127.0.0.2').expect('X-RateLimit-Remaining', '59');
    await desde('127.0.0.2').expect('X-RateLimit-Remaining', '58');
    await desde('127.0.0.3').expect('X-RateLimit-Remaining', '59');
  });

  it('`CLIENT_IP_HEADER` cambia la cabecera que se cree', async () => {
    await app.close();
    await levantar({ CLIENT_IP_HEADER: ' X-Real-IP ' });

    expect(
      await seisIntentos((n) => ({ 'x-real-ip': `203.0.113.${n}` })),
    ).toEqual(PASAN_TODOS);
    expect(
      await seisIntentos((n) => ({ 'do-connecting-ip': `198.51.100.${n}` })),
    ).toEqual(CORTA_EL_SEXTO);
  });

  it('con `CLIENT_IP_HEADER` vacía no se cree ninguna', async () => {
    await app.close();
    await levantar({ CLIENT_IP_HEADER: '' });

    expect(
      await seisIntentos((n) => ({ 'do-connecting-ip': `198.51.100.${n}` })),
    ).toEqual(CORTA_EL_SEXTO);
  });

  it('una ruta sin límite propio admite 60 por minuto', async () => {
    await servidor().get('/').expect('X-RateLimit-Reset', '60').expect(200);

    for (let n = 2; n <= 60; n++) {
      await servidor().get('/').expect(200);
    }

    await servidor().get('/').expect(429);
  });

  it('la aplicación lo lleva puesto', async () => {
    // `AppModule` valida el entorno al importarse.
    Object.assign(process.env, ENTORNO);
    const { AppModule } = await import('../src/app.module');

    expect(Reflect.getMetadata('imports', AppModule)).toContain(
      LimitePeticionesModule,
    );
  }, 30_000);
});
