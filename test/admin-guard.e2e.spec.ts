import 'reflect-metadata';
import { INestApplication, UnauthorizedException } from '@nestjs/common';
import { CacheModule } from '@nestjs/cache-manager';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { TokenService } from '../src/auth/token.service';
import { UsuarioRol } from '../src/entities/usuario.entity';
import { PaquetesController } from '../src/paquetes/paquetes.controller';
import { PaquetesService } from '../src/paquetes/paquetes.service';
import { PaquetesConsultasService } from '../src/paquetes/application/paquetes-consultas.service';
import { ListadoPaquetesService } from '../src/paquetes/application/listado-paquetes.service';
import { CrearPaqueteService } from '../src/paquetes/application/crear-paquete.service';
import { ActualizarPaqueteService } from '../src/paquetes/application/actualizar-paquete.service';
import { ExcelService } from '../src/excel/excel.service';
import { PdfService } from '../src/pdf/pdf.service';
import { MayoristasController } from '../src/mayoristas/presentation/mayoristas.controller';
import { MayoristasService } from '../src/mayoristas/application/mayoristas.service';

/**
 * Hasta este cambio, diez rutas `GET` de administración respondían **sin
 * ninguna credencial**: no tenían `@UseGuards` ni en el método ni en la clase, y
 * el único guard global de la aplicación es `ThrottlerGuard`, que solo limita el
 * ritmo. Venía de antes del refactor (en `main` están igual de abiertas).
 *
 * Estas pruebas fijan el comportamiento nuevo levantando un Nest de verdad con
 * los **controladores reales** y el `AdminGuard` real. Lo único falso es el
 * `TokenService` —para no necesitar firmar JWT— y los servicios de aplicación,
 * que aquí solo existen para que el controlador se pueda instanciar sin base de
 * datos.
 *
 * Los dobles devuelven un cuerpo reconocible **a propósito**: si el guard
 * desapareciera, la petición sin token no daría 500 por falta de dependencias,
 * daría 200 con ese cuerpo. Así la prueba distingue «cerrado» de «roto».
 */

const UUID = '11111111-1111-4111-8111-111111111111';

/** Las diez rutas que estaban abiertas, tal y como las ve un cliente HTTP. */
const RUTAS_CERRADAS: [string, string][] = [
  ['admin/paquetes', '/admin/paquetes'],
  ['admin/paquetes/stats/overview', '/admin/paquetes/stats/overview'],
  ['admin/paquetes/:id', `/admin/paquetes/${UUID}`],
  ['admin/paquetes/deleted/list', '/admin/paquetes/deleted/list'],
  ['admin/paquetes/excel/:id', `/admin/paquetes/excel/${UUID}`],
  ['admin/paquetes/pdf/:id', `/admin/paquetes/pdf/${UUID}`],
  ['admin/mayoristas', '/admin/mayoristas'],
  ['admin/mayoristas/stats/overview', '/admin/mayoristas/stats/overview'],
  ['admin/mayoristas/:id', `/admin/mayoristas/${UUID}`],
  ['admin/mayoristas/deleted/list', '/admin/mayoristas/deleted/list'],
];

const CUERPO_DOBLE = { señal: 'el handler se ejecutó' };

describe('Las rutas GET de administración exigen token de administrador', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const paquetesDoble = {
      findDeleted: () => CUERPO_DOBLE,
      softDelete: () => true,
      restore: () => true,
      hardDelete: () => true,
      createImage: () => CUERPO_DOBLE,
    };
    const consultasDoble = {
      getPaquetesStats: () => CUERPO_DOBLE,
      findOne: () => ({ id: UUID, codigoUrl: 'x', usuariosAutorizados: [] }),
      findAllCustomHotelsFull: () => CUERPO_DOBLE,
      obtenerParaCotizacion: () => ({ id: UUID }),
    };
    const mayoristasDoble = {
      findAllPaginated: () => CUERPO_DOBLE,
      getMayoristasStats: () => CUERPO_DOBLE,
      findOne: () => CUERPO_DOBLE,
      findDeleted: () => CUERPO_DOBLE,
    };

    const modulo = await Test.createTestingModule({
      imports: [CacheModule.register()],
      controllers: [PaquetesController, MayoristasController],
      providers: [
        {
          provide: TokenService,
          useValue: {
            // El doble solo distingue un token bueno de todo lo demás; que el
            // JWT se verifique de verdad es cosa de las pruebas de TokenService.
            verificar: (token: string) => {
              if (token === 'token-de-admin') {
                return { sub: UUID, rol: UsuarioRol.ADMIN };
              }
              if (token === 'token-de-usuario') {
                return { sub: UUID, rol: UsuarioRol.USUARIO };
              }
              throw new UnauthorizedException('Token inválido');
            },
          },
        },
        { provide: PaquetesService, useValue: paquetesDoble },
        { provide: PaquetesConsultasService, useValue: consultasDoble },
        {
          provide: ListadoPaquetesService,
          useValue: { findAllPaginated: () => CUERPO_DOBLE },
        },
        {
          provide: CrearPaqueteService,
          useValue: { create: () => CUERPO_DOBLE },
        },
        {
          provide: ActualizarPaqueteService,
          useValue: { update: () => CUERPO_DOBLE },
        },
        {
          provide: ExcelService,
          useValue: { generatePaqueteExcel: () => Buffer.from('xlsx') },
        },
        {
          provide: PdfService,
          useValue: { generarCotizacionPDF: () => Buffer.from('pdf') },
        },
        { provide: MayoristasService, useValue: mayoristasDoble },
      ],
    }).compile();

    app = modulo.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  /** `getHttpServer()` devuelve `any`; se acota aquí y no en cuarenta llamadas. */
  const servidor = () =>
    request(app.getHttpServer() as Parameters<typeof request>[0]);

  describe('sin credenciales', () => {
    it.each(RUTAS_CERRADAS)('GET /%s responde 401', async (_nombre, ruta) => {
      const res = await servidor().get(ruta);

      expect(res.status).toBe(401);
      // Que no se haya colado nada del cuerpo real en la respuesta.
      expect(JSON.stringify(res.body)).not.toContain('el handler se ejecutó');
    });
  });

  describe('con un token que no vale', () => {
    it.each(RUTAS_CERRADAS)(
      'GET /%s responde 401 con un token inventado',
      async (_nombre, ruta) => {
        const res = await servidor()
          .get(ruta)
          .set('Authorization', 'Bearer esto-no-es-un-token');

        expect(res.status).toBe(401);
      },
    );
  });

  describe('con un token válido pero sin rol de administrador', () => {
    it.each(RUTAS_CERRADAS)('GET /%s responde 403', async (_nombre, ruta) => {
      const res = await servidor()
        .get(ruta)
        .set('Authorization', 'Bearer token-de-usuario');

      expect(res.status).toBe(403);
    });
  });

  /**
   * La otra mitad: que el guard no haya cerrado de más. Sin esto, un guard que
   * rechazara siempre pasaría las pruebas de arriba.
   */
  describe('con token de administrador', () => {
    it.each(RUTAS_CERRADAS)('GET /%s deja pasar', async (_nombre, ruta) => {
      const res = await servidor()
        .get(ruta)
        .set('Authorization', 'Bearer token-de-admin');

      expect(res.status).toBe(200);
    });
  });
});
