import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { getRepositoryToken } from '@nestjs/typeorm';
import { CleanupService } from '../src/common/services/cleanup.service';
import { StoragePort } from '../src/shared/ports/storage.port';
import { Paquete } from '../src/paquetes/entidades/paquete.entity';
import { Usuario } from '../src/entities/usuario.entity';
import { Mayoristas } from '../src/entities/mayoristas.entity';
import { Imagen } from '../src/entities/imagen.entity';

/**
 * Pruebas del servicio de limpieza.
 *
 * Nota: hasta el bloque G del backlog este archivo NO se ejecutaba (`jest`
 * tenía `rootDir: "src"`, así que nunca descubría `test/`). Al arreglar la
 * configuración quedó a la vista que el espectro de dependencias del servicio
 * había cambiado y el módulo de prueba ya no compilaba.
 */

const configuracionLimpieza = {
  retentionDays: 14,
  cleanupHour: 4,
  cleanupMinute: 30,
  enableAutoHardDelete: true,
  enableAutoImageCleanup: false,
  enableDetailedLogs: false,
};

function repositorioMock() {
  const execute = jest.fn().mockResolvedValue({ affected: 0 });

  return {
    createQueryBuilder: jest.fn(() => ({
      delete: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([]),
      getRawMany: jest.fn().mockResolvedValue([]),
      execute,
    })),
    count: jest.fn().mockResolvedValue(0),
    find: jest.fn().mockResolvedValue([]),
    delete: jest.fn().mockResolvedValue({ affected: 0 }),
  };
}

describe('CleanupService', () => {
  let service: CleanupService;
  let module: TestingModule;
  let schedulerRegistry: { addCronJob: jest.Mock; deleteCronJob: jest.Mock };

  beforeEach(async () => {
    schedulerRegistry = {
      addCronJob: jest.fn(),
      deleteCronJob: jest.fn(),
    };

    module = await Test.createTestingModule({
      providers: [
        CleanupService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((clave: string) =>
              clave === 'cleanup' ? configuracionLimpieza : undefined,
            ),
          },
        },
        { provide: SchedulerRegistry, useValue: schedulerRegistry },
        {
          // El servicio depende del puerto, no de Cloudinary: el mock ya no
          // tiene que imitar la forma de un proveedor concreto.
          provide: StoragePort,
          useValue: { eliminar: jest.fn() },
        },
        { provide: getRepositoryToken(Paquete), useValue: repositorioMock() },
        { provide: getRepositoryToken(Usuario), useValue: repositorioMock() },
        {
          provide: getRepositoryToken(Mayoristas),
          useValue: repositorioMock(),
        },
        { provide: getRepositoryToken(Imagen), useValue: repositorioMock() },
      ],
    }).compile();

    service = module.get<CleanupService>(CleanupService);
  });

  afterEach(async () => {
    // `onModuleInit` arranca un cron real: hay que pararlo o Jest se queda con
    // un timer activo y el worker no termina.
    for (const [, job] of schedulerRegistry.addCronJob.mock.calls) {
      job.stop();
    }

    await module?.close();
  });

  it('se instancia', () => {
    expect(service).toBeDefined();
  });

  it('toma la configuración del namespace "cleanup"', () => {
    expect(service).toHaveProperty('config', configuracionLimpieza);
  });

  describe('onModuleInit', () => {
    it('programa el cron con la hora configurada, no con una fija', () => {
      service.onModuleInit();

      expect(schedulerRegistry.addCronJob).toHaveBeenCalledTimes(1);

      const [nombre, job] = schedulerRegistry.addCronJob.mock.calls[0];
      expect(nombre).toBe('limpieza-automatica');

      // La regresión que esto cubre: antes el decorador era `@Cron('0 2 * * *')`
      // y cualquier CLEANUP_HOUR distinto de 2 desactivaba la limpieza entera.
      expect(String(job.cronTime.source)).toBe('30 4 * * *');
    });
  });

  describe('runAutomaticCleanup', () => {
    it('descarta una segunda ejecución mientras hay otra en curso', async () => {
      let liberar: () => void = () => {};
      const enCurso = new Promise<void>((resolve) => {
        liberar = resolve;
      });

      const spy = jest
        .spyOn(service, 'hardDeleteExpiredRecords')
        .mockImplementation(() => enCurso);

      const primera = service.runAutomaticCleanup();
      const segunda = service.runAutomaticCleanup();

      await segunda;
      expect(spy).toHaveBeenCalledTimes(1);

      liberar();
      await primera;

      // Terminada la primera, la guardia se libera.
      await service.runAutomaticCleanup();
      expect(spy).toHaveBeenCalledTimes(2);
    });
  });
});
