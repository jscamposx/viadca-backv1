import 'reflect-metadata';
import { Global, Logger, Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import * as request from 'supertest';
import {
  configuracionesRegistradas,
  registrarEnvValidado,
} from '../src/core/config';
import { validarEnv } from '../src/core/config/env.validation';
import { ResenasModule } from '../src/resenas/resenas.module';
import { CachePort } from '../src/shared/ports/cache.port';
import {
  CacheEnMemoria,
  MysqlFalso,
  PLACE,
  PRODUCCION,
} from './resenas.dobles';

/** Lo que hace falta de `InfrastructureModule`, sin Cloudinary ni correo. */
@Global()
@Module({
  providers: [{ provide: CachePort, useClass: CacheEnMemoria }],
  exports: [CachePort],
})
class InfraestructuraFalsa {}

/**
 * El módulo de verdad, con la configuración de verdad. Olvidar una entidad, un
 * puerto, un controlador o el espacio de configuración pasa el typecheck, y solo
 * se nota al arrancar o cuando la ruta responde 404.
 */
it('ResenasModule arranca con todas sus piezas y publica sus dos rutas', async () => {
  const avisos = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  // Sin la clave: con ella, al arrancar llamaría a Google.
  registrarEnvValidado(validarEnv({ ...PRODUCCION, GOOGLE_PLACE_ID: PLACE }));

  const modulo = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        load: configuracionesRegistradas,
      }),
      TypeOrmModule.forRoot({
        ...new MysqlFalso().opciones,
        autoLoadEntities: true,
      }),
      InfraestructuraFalsa,
      ResenasModule,
    ],
  }).compile();
  const app = modulo.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ transform: true }));
  await app.init();

  const servidor = request(
    app.getHttpServer() as Parameters<typeof request>[0],
  );
  await servidor.get('/resenas').expect(200);
  await servidor.post('/admin/resenas/sincronizar').expect(401);

  await app.close();
  avisos.mockRestore();
});
