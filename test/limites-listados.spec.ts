import 'reflect-metadata';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import {
  LIMITE_MAXIMO_POR_PAGINA,
  MAXIMO_SIN_PAGINAR,
  PaginationDto,
} from '../src/paquetes/dto/pagination.dto';
import { ListadoPaquetesService } from '../src/paquetes/application/listado-paquetes.service';

/**
 * Topes de los listados grandes (Fase 5).
 *
 * Antes `limit` no tenía techo y `noPagination=true` devolvía la tabla entera.
 * El comentario que había en el DTO tenía razón en una cosa: acotar solo uno no
 * protege de nada, porque quien quiera la tabla completa usa el otro. Por eso
 * esto es **una sola decisión** y se prueba junta.
 *
 * La elección de fondo, y lo que estas pruebas fijan: por encima del tope se
 * **falla con 400**, no se devuelve una página recortada. Pedir 5.000 y recibir
 * 100 sin aviso es un fallo que reaparece semanas después como «faltan datos».
 */
describe('Topes de los listados', () => {
  async function erroresDe(query: Record<string, unknown>) {
    const dto = plainToInstance(PaginationDto, query, {
      enableImplicitConversion: true,
    });
    return validate(dto);
  }

  describe('limit', () => {
    it.each([1, 6, 50, LIMITE_MAXIMO_POR_PAGINA])(
      'acepta %i',
      async (limit) => {
        expect(await erroresDe({ limit })).toHaveLength(0);
      },
    );

    it.each([LIMITE_MAXIMO_POR_PAGINA + 1, 500, 99999])(
      'rechaza %i',
      async (limit) => {
        const errores = await erroresDe({ limit });

        expect(errores).toHaveLength(1);
        expect(errores[0].constraints?.max).toContain(
          String(LIMITE_MAXIMO_POR_PAGINA),
        );
      },
    );

    it('sigue rechazando el 0 y los negativos, como antes', async () => {
      expect(await erroresDe({ limit: 0 })).toHaveLength(1);
      expect(await erroresDe({ limit: -5 })).toHaveLength(1);
    });

    it('el valor por defecto sigue siendo 6: el tope no cambia el uso normal', () => {
      const dto = plainToInstance(PaginationDto, {});

      expect(dto.limit).toBe(6);
    });
  });

  describe('noPagination', () => {
    /** El servicio con un repositorio falso que dice cuántas filas hay. */
    function servicioCon(total: number) {
      const qb = {
        clone: () => qb,
        distinct: () => qb,
        getCount: async () => total,
        leftJoinAndSelect: () => qb,
        leftJoin: () => qb,
        where: () => qb,
        andWhere: () => qb,
        orderBy: () => qb,
        addOrderBy: () => qb,
        skip: () => qb,
        take: () => qb,
        offset: () => qb,
        limit: () => qb,
        select: () => qb,
        addSelect: () => qb,
        groupBy: () => qb,
        getMany: async () => [],
        // El listado pide primero los ids de la página y solo después sus
        // datos. Aquí se devuelve uno para que la segunda consulta llegue a
        // lanzarse: con la lista vacía el servicio corta antes y estas pruebas
        // dejarían de cubrir el camino que les importa, el del tope.
        getRawMany: async () => [{ id: 'id-de-prueba' }],
      };
      const repo = { createQueryBuilder: () => qb };
      return new ListadoPaquetesService(repo as never);
    }

    it('falla con 400 cuando la tabla pasa del tope', async () => {
      const servicio = servicioCon(MAXIMO_SIN_PAGINAR + 1);

      await expect(
        servicio.findAllPaginated({ noPagination: true } as never),
      ).rejects.toThrow(/noPagination/);
    });

    it('el mensaje dice cuántos hay y qué hacer en su lugar', async () => {
      const servicio = servicioCon(4321);

      await expect(
        servicio.findAllPaginated({ noPagination: true } as never),
      ).rejects.toThrow(/4321[\s\S]*page.*limit|limit[\s\S]*4321/);
    });

    it('justo en el tope todavía pasa', async () => {
      const servicio = servicioCon(MAXIMO_SIN_PAGINAR);

      await expect(
        servicio.findAllPaginated({ noPagination: true } as never),
      ).resolves.toBeDefined();
    });

    it('sin noPagination el tamaño de la tabla da igual', async () => {
      const servicio = servicioCon(MAXIMO_SIN_PAGINAR * 10);

      await expect(
        servicio.findAllPaginated({ page: 1, limit: 6 } as never),
      ).resolves.toBeDefined();
    });
  });

  describe('la relación entre los dos topes', () => {
    it('noPagination admite más que una página, que es el sentido de tenerlo', () => {
      expect(MAXIMO_SIN_PAGINAR).toBeGreaterThan(LIMITE_MAXIMO_POR_PAGINA);
    });
  });
});
