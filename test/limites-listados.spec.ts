import 'reflect-metadata';
import {
  ArgumentMetadata,
  BadRequestException,
  ValidationPipe,
} from '@nestjs/common';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import {
  LIMITE_MAXIMO_POR_PAGINA,
  MAXIMO_SIN_PAGINAR,
  PaginationDto,
} from '../src/paquetes/dto/pagination.dto';
import { ListadoPaquetesService } from '../src/paquetes/application/listado-paquetes.service';
import { PaquetesPublicoQueryDto } from '../src/paquetes/dto/paquetes-publico-query.dto';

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
        getCount: () => Promise.resolve(total),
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
        getMany: () => Promise.resolve([]),
        // El listado pide primero los ids de la página y solo después sus
        // datos. Aquí se devuelve uno para que la segunda consulta llegue a
        // lanzarse: con la lista vacía el servicio corta antes y estas pruebas
        // dejarían de cubrir el camino que les importa, el del tope.
        getRawMany: () => Promise.resolve([{ id: 'id-de-prueba' }]),
      };
      const repo = { createQueryBuilder: () => qb };
      return new ListadoPaquetesService(repo as never);
    }

    it('falla con 400 cuando la tabla pasa del tope', async () => {
      const servicio = servicioCon(MAXIMO_SIN_PAGINAR + 1);

      await expect(
        servicio.findAllPaginated({ noPagination: true }),
      ).rejects.toThrow(/noPagination/);
    });

    it('el mensaje dice cuántos hay y qué hacer en su lugar', async () => {
      const servicio = servicioCon(4321);

      await expect(
        servicio.findAllPaginated({ noPagination: true }),
      ).rejects.toThrow(/4321[\s\S]*page.*limit|limit[\s\S]*4321/);
    });

    it('justo en el tope todavía pasa', async () => {
      const servicio = servicioCon(MAXIMO_SIN_PAGINAR);

      await expect(
        servicio.findAllPaginated({ noPagination: true }),
      ).resolves.toBeDefined();
    });

    it('sin noPagination el tamaño de la tabla da igual', async () => {
      const servicio = servicioCon(MAXIMO_SIN_PAGINAR * 10);

      await expect(
        servicio.findAllPaginated({ page: 1, limit: 6 }),
      ).resolves.toBeDefined();
    });
  });

  describe('la relación entre los dos topes', () => {
    it('noPagination admite más que una página, que es el sentido de tenerlo', () => {
      expect(MAXIMO_SIN_PAGINAR).toBeGreaterThan(LIMITE_MAXIMO_POR_PAGINA);
    });
  });
});

/**
 * Tope del listado público (`GET /paquetes/listado`).
 *
 * Se prueba con el `ValidationPipe` de verdad, con las mismas opciones que
 * `main.ts`, porque lo que aquí importa —que `noPagination` no llegue— depende
 * de `whitelist: true`, y eso lo hace el pipe, no el DTO.
 */
describe('Tope del listado público', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: false,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
    // El `exceptionFactory` de `main.ts` arma la forma de respuesta que consume
    // el frontend; aquí solo interesa poder leer qué restricción falló, así que
    // se juntan en el mensaje. Lo que se prueba es que el pipe **rechaza**, no
    // cómo se serializa el error.
    exceptionFactory: (errores) =>
      new BadRequestException(
        errores.flatMap((e) => Object.values(e.constraints ?? {})).join('; '),
      ),
  });

  const metadatos: ArgumentMetadata = {
    type: 'query',
    metatype: PaquetesPublicoQueryDto,
  };

  async function validar(query: Record<string, unknown>) {
    return pipe.transform(query, metadatos) as Promise<Record<string, unknown>>;
  }

  it('sin parámetros, la primera página de 12', async () => {
    await expect(validar({})).resolves.toMatchObject({ page: 1, limit: 12 });
  });

  it('acepta el tope y rechaza pasarse', async () => {
    await expect(
      validar({ limit: String(LIMITE_MAXIMO_POR_PAGINA) }),
    ).resolves.toMatchObject({ limit: LIMITE_MAXIMO_POR_PAGINA });

    await expect(
      validar({ limit: String(LIMITE_MAXIMO_POR_PAGINA + 1) }),
    ).rejects.toThrow(String(LIMITE_MAXIMO_POR_PAGINA));
  });

  it('rechaza page 0 y negativos', async () => {
    await expect(validar({ page: '0' })).rejects.toThrow(/page/);
    await expect(validar({ page: '-3' })).rejects.toThrow(/page/);
  });

  it('descarta `noPagination`: en una ruta sin autenticar no se hereda', async () => {
    // Es el parámetro que devolvería el catálogo entero, que es justo lo que
    // esta paginación viene a quitar. Por eso el DTO no extiende
    // `PaginationDto`: heredarlo sin querer sería fácil y no se vería.
    const salida = await validar({ noPagination: 'true', page: '1' });

    expect(salida.noPagination).toBeUndefined();
  });

  it('descarta `search`, que tampoco se declaró', async () => {
    const salida = await validar({ search: 'playa' });

    expect(salida.search).toBeUndefined();
  });

  it('un parámetro de más no rompe la petición', async () => {
    // `forbidNonWhitelisted` está en `false` a propósito: un `utm_source` o un
    // `_t=123` para romper caché no debe devolver 400 en una ruta pública.
    await expect(
      validar({ page: '2', utm_source: 'boletin' }),
    ).resolves.toMatchObject({ page: 2 });
  });
});
