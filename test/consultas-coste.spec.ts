import 'reflect-metadata';
import { PaquetesConsultasService } from '../src/paquetes/application/paquetes-consultas.service';
import { PaquetesPublicoService } from '../src/paquetes/application/paquetes-publico.service';
import { ListadoPaquetesService } from '../src/paquetes/application/listado-paquetes.service';

/**
 * Pruebas de **coste** de las consultas, no de su resultado.
 *
 * Sin base de datos no se puede cronometrar nada, así que lo que se mide aquí es
 * lo único que sí se puede medir y además es lo que de verdad determina el
 * coste: **cuántas consultas se lanzan y qué se le pide a cada una**. Un
 * `find` que trae tres colecciones y descarta casi todo no se arregla con un
 * índice, y un cronómetro contra una tabla de diez filas no lo habría delatado.
 *
 * Cada prueba fija además la salida, para que optimizar no pueda cambiarla sin
 * que algo se ponga rojo.
 */
describe('coste de las consultas de paquetes', () => {
  /** Repositorio falso que apunta qué se le pidió. */
  function repoFalso(resultados: { find?: unknown; count?: number[] }) {
    const llamadas: { find: unknown[]; count: unknown[] } = {
      find: [],
      count: [],
    };
    const cuentas = [...(resultados.count ?? [])];

    const repo = {
      find: jest.fn((opciones: unknown) => {
        llamadas.find.push(opciones);
        return Promise.resolve(resultados.find ?? []);
      }),
      count: jest.fn((opciones: unknown) => {
        llamadas.count.push(opciones);
        return Promise.resolve(cuentas.shift() ?? 0);
      }),
      createQueryBuilder: jest.fn(),
    };

    return { repo, llamadas };
  }

  describe('getPaquetesStats', () => {
    it('devuelve los mismos cuatro números que antes', async () => {
      const { repo } = repoFalso({ count: [10, 7] });
      const consultas = new PaquetesConsultasService(repo as never);

      // Exactamente la misma forma de respuesta que con tres consultas.
      await expect(consultas.getPaquetesStats()).resolves.toEqual({
        total: 10,
        paquetes: 10,
        activos: 7,
        inactivos: 3,
      });
    });

    it('gasta dos consultas, no tres: `inactivos` se deriva', async () => {
      const { repo, llamadas } = repoFalso({ count: [10, 7] });
      const consultas = new PaquetesConsultasService(repo as never);

      await consultas.getPaquetesStats();

      expect(llamadas.count).toHaveLength(2);

      // Y ninguna de las dos pregunta por los inactivos: `inactivos` sale de
      // una resta, no de una tercera consulta. Se mira el campo `activo` de
      // cada `where`, no el JSON entero: buscar la cadena `"false"` en el
      // volcado da un falso positivo en cuanto algo más la contiene —`IsNull()`
      // se serializa con `_useParameter: false`, y la prueba se puso roja sin
      // que el comportamiento cambiase.
      const filtrosActivo = (
        llamadas.count as { where?: { activo?: unknown } }[]
      ).map((opciones) => opciones.where?.activo);

      expect(filtrosActivo).toEqual([undefined, true]);
    });

    it('las dos consultas salen a la vez, no encadenadas', async () => {
      // Si fueran secuenciales, la segunda no habría salido todavía cuando la
      // primera aún no ha resuelto. Esto distingue `Promise.all` de dos
      // `await`, que es justo el viaje de ida y vuelta que se quería ahorrar.
      let soltar!: () => void;
      const primeraEnCurso = new Promise<void>((r) => {
        soltar = r;
      });

      let emitidas = 0;
      const repo = {
        count: jest.fn(() => {
          emitidas += 1;
          return emitidas === 1
            ? primeraEnCurso.then(() => 10)
            : Promise.resolve(7);
        }),
      };
      const consultas = new PaquetesConsultasService(repo as never);

      const pendiente = consultas.getPaquetesStats();
      await Promise.resolve();

      expect(emitidas).toBe(2);

      soltar();
      await expect(pendiente).resolves.toMatchObject({ total: 10, activos: 7 });
    });

    it('con la tabla vacía no inventa inactivos negativos', async () => {
      const { repo } = repoFalso({ count: [0, 0] });
      const consultas = new PaquetesConsultasService(repo as never);

      await expect(consultas.getPaquetesStats()).resolves.toEqual({
        total: 0,
        paquetes: 0,
        activos: 0,
        inactivos: 0,
      });
    });
  });

  describe('findAllCustomHotelsFull', () => {
    /** Un paquete con su hotel y las imágenes del hotel. */
    function paquete(
      id: string,
      hotel: {
        placeId?: string;
        isCustom: boolean;
        imagenes?: number[];
      } | null,
    ) {
      return {
        id,
        codigoUrl: `c-${id}`,
        titulo: `T ${id}`,
        activo: true,
        creadoEn: new Date(),
        hotel: hotel
          ? {
              id: `h-${id}`,
              placeId: hotel.placeId,
              isCustom: hotel.isCustom,
              imagenes: (hotel.imagenes ?? []).map((orden) => ({
                orden,
                contenido: `img-${id}-${orden}`,
              })),
            }
          : null,
      };
    }

    it('el filtro por hotel personalizado va en la consulta, no en el bucle', async () => {
      const { repo, llamadas } = repoFalso({ find: [] });
      const consultas = new PaquetesConsultasService(repo as never);

      await consultas.findAllCustomHotelsFull();

      // Esto es la optimización: antes el `where` solo traía `eliminadoEn` y el
      // `isCustom` se comprobaba después en JavaScript, así que MySQL mandaba
      // el catálogo entero —con las imágenes de cada hotel, y `contenido` es
      // `mediumtext`— para que el bucle tirase casi todo.
      const opciones = llamadas.find[0] as {
        where: { hotel?: { isCustom?: boolean } };
      };
      expect(opciones.where.hotel).toEqual({ isCustom: true });
    });

    it('sigue descartando en memoria un hotel no personalizado que se cuele', async () => {
      // La comprobación del bucle se conserva: si alguien afloja el `where`, el
      // resultado sigue siendo correcto en vez de colarse hoteles normales.
      const filas = [paquete('x', { isCustom: false, placeId: 'p' })];
      const { repo } = repoFalso({ find: filas });
      const consultas = new PaquetesConsultasService(repo as never);

      expect(await consultas.findAllCustomHotelsFull()).toEqual([]);
    });

    it('ordena las imágenes por `orden` y devuelve la primera', async () => {
      const filas = [
        paquete('1', { isCustom: true, placeId: 'p1', imagenes: [2, 0, 1] }),
      ];
      const { repo } = repoFalso({ find: filas });
      const consultas = new PaquetesConsultasService(repo as never);

      const [uno] = await consultas.findAllCustomHotelsFull();

      expect(uno.primera_imagen).toBe('img-1-0');
    });

    it('deduplica por placeId y se queda con el primero que llega', async () => {
      const filas = [
        paquete('nuevo', { isCustom: true, placeId: 'mismo', imagenes: [0] }),
        paquete('viejo', { isCustom: true, placeId: 'mismo', imagenes: [0] }),
      ];
      const { repo } = repoFalso({ find: filas });
      const consultas = new PaquetesConsultasService(repo as never);

      const resultado = await consultas.findAllCustomHotelsFull();

      expect(resultado).toHaveLength(1);
      expect(resultado[0].paquete.id).toBe('nuevo');
    });

    it('un hotel sin placeId se deduplica por su id', async () => {
      const filas = [
        paquete('a', { isCustom: true, imagenes: [0] }),
        paquete('b', { isCustom: true, imagenes: [0] }),
      ];
      const { repo } = repoFalso({ find: filas });
      const consultas = new PaquetesConsultasService(repo as never);

      // Ids de hotel distintos: no se deduplican.
      expect(await consultas.findAllCustomHotelsFull()).toHaveLength(2);
    });

    it('un paquete sin hotel no rompe nada', async () => {
      const { repo } = repoFalso({ find: [paquete('sin', null)] });
      const consultas = new PaquetesConsultasService(repo as never);

      expect(await consultas.findAllCustomHotelsFull()).toEqual([]);
    });

    it('un hotel sin imágenes devuelve primera_imagen null', async () => {
      const filas = [
        paquete('1', { isCustom: true, placeId: 'p', imagenes: [] }),
      ];
      const { repo } = repoFalso({ find: filas });
      const consultas = new PaquetesConsultasService(repo as never);

      const [uno] = await consultas.findAllCustomHotelsFull();

      expect(uno.primera_imagen).toBeNull();
    });
  });

  describe('findAllPublicSimple', () => {
    function paquetePublico(
      id: string,
      imagenes: number[],
      destinos: number[],
    ) {
      return {
        id,
        codigoUrl: `c-${id}`,
        titulo: `T ${id}`,
        precio_total: '100.00',
        moneda: 'MXN',
        duracion_dias: 5,
        activo: true,
        descuento: 0,
        favorito: false,
        personas: 2,
        esPublico: true,
        tipoAcceso: 'publico',
        imagenes: imagenes.map((orden) => ({
          orden,
          contenido: `img-${id}-${orden}`,
        })),
        destinos: destinos.map((orden) => ({
          orden,
          ciudad: `ciudad-${orden}`,
          estado: 'E',
          pais: 'P',
        })),
        mayoristas: [{ tipo_producto: 'A' }, { tipo_producto: 'A' }],
      };
    }

    it('la consulta de ids no une ninguna colección', async () => {
      const filas = [paquetePublico('1', [3, 1, 2, 0], [1, 0])];
      const { repo, llamadas } = repoFalso({ find: filas, count: [1] });
      const publico = new PaquetesPublicoService(repo as never);

      await publico.findAllPublicSimple();

      // Aquí se unen **dos** colecciones, así que la unión no suma: multiplica.
      // Ocho imágenes por tres destinos son 24 filas por paquete para devolver
      // uno. La consulta que elige la página no debe pagar eso.
      const ids = llamadas.find[0] as {
        relations?: string[];
        select?: unknown;
      };

      expect(ids.relations).toBeUndefined();
      expect(ids.select).toEqual({ id: true });
    });

    it('la consulta de datos sí trae las tres colecciones, ya acotada', async () => {
      const filas = [paquetePublico('1', [3, 1, 2, 0], [1, 0])];
      const { repo, llamadas } = repoFalso({ find: filas, count: [1] });
      const publico = new PaquetesPublicoService(repo as never);

      await publico.findAllPublicSimple();

      const datos = llamadas.find[1] as {
        relations: string[];
        where: { id?: unknown };
      };

      expect(datos.relations).toEqual(['imagenes', 'destinos', 'mayoristas']);
      // Y acotada a los ids de la página, no al catálogo.
      expect(datos.where.id).toBeDefined();
    });

    it('cuenta y pide los ids a la vez, no encadenados', async () => {
      const filas = [paquetePublico('1', [0], [0])];
      let countResuelto = false;
      let idsPedidosAntesDeResolverCount = false;

      const repo = {
        find: jest.fn((opciones: { select?: unknown }) => {
          if (opciones.select) {
            idsPedidosAntesDeResolverCount = !countResuelto;
          }
          return Promise.resolve(filas);
        }),
        count: jest.fn(
          () =>
            new Promise((resolve) =>
              setTimeout(() => {
                countResuelto = true;
                resolve(1);
              }, 10),
            ),
        ),
        createQueryBuilder: jest.fn(),
      };

      await new PaquetesPublicoService(repo as never).findAllPublicSimple();

      // Ninguna de las dos depende de la otra: encadenarlas sería un viaje de
      // ida y vuelta de más en la ruta más transitada de la aplicación.
      expect(idsPedidosAntesDeResolverCount).toBe(true);
    });

    it('la salida: primera imagen por `orden`, destinos ordenados y tipos únicos', async () => {
      const filas = [paquetePublico('1', [3, 1, 2, 0], [1, 0])];
      const { repo } = repoFalso({ find: filas, count: [1] });
      const publico = new PaquetesPublicoService(repo as never);

      const {
        data: [uno],
      } = await publico.findAllPublicSimple();

      expect(uno.primera_imagen).toBe('img-1-0');
      expect(uno.destinos.map((d) => d.ciudad)).toEqual([
        'ciudad-0',
        'ciudad-1',
      ]);
      // Dos mayoristas del mismo tipo colapsan a uno.
      expect(uno.mayoristas_tipos).toEqual(['A']);
      expect(uno.precio_total).toBe(100);
    });

    it('sin imágenes, primera_imagen es null', async () => {
      const { repo } = repoFalso({
        find: [paquetePublico('1', [], [0])],
        count: [1],
      });
      const publico = new PaquetesPublicoService(repo as never);

      const {
        data: [uno],
      } = await publico.findAllPublicSimple();

      expect(uno.primera_imagen).toBeNull();
    });

    describe('la envoltura de paginación', () => {
      it('aplica page y limit a la consulta de ids', async () => {
        const { repo, llamadas } = repoFalso({
          find: [paquetePublico('1', [0], [0])],
          count: [100],
        });

        await new PaquetesPublicoService(repo as never).findAllPublicSimple({
          page: 3,
          limit: 10,
        });

        expect(llamadas.find[0]).toMatchObject({ skip: 20, take: 10 });
      });

      it('sin parámetros devuelve la primera página de 12', async () => {
        const { repo, llamadas } = repoFalso({
          find: [paquetePublico('1', [0], [0])],
          count: [100],
        });

        const respuesta = await new PaquetesPublicoService(
          repo as never,
        ).findAllPublicSimple();

        // El contrato cambió, pero una petición sin parámetros tiene que seguir
        // funcionando: devuelve una página, no el catálogo.
        expect(llamadas.find[0]).toMatchObject({ skip: 0, take: 12 });
        expect(respuesta.pagination).toEqual({
          currentPage: 1,
          totalPages: 9,
          totalItems: 100,
          itemsPerPage: 12,
          hasNextPage: true,
          hasPreviousPage: false,
        });
      });

      it('con el catálogo vacío no se inventa una página cero', async () => {
        const { repo } = repoFalso({ find: [], count: [0] });

        const respuesta = await new PaquetesPublicoService(
          repo as never,
        ).findAllPublicSimple();

        expect(respuesta.data).toEqual([]);
        expect(respuesta.pagination.totalPages).toBe(1);
        expect(respuesta.pagination.hasNextPage).toBe(false);
      });

      it('una página fuera de rango no lanza la consulta de datos', async () => {
        const { repo, llamadas } = repoFalso({ find: [], count: [100] });

        const respuesta = await new PaquetesPublicoService(
          repo as never,
        ).findAllPublicSimple({ page: 99, limit: 10 });

        // `In([])` no filtra nada: sin este corte, la segunda consulta traería
        // el catálogo entero con sus tres colecciones. Es el mismo fallo que ya
        // apareció en el listado de administración, aquí evitado de antemano.
        expect(llamadas.find).toHaveLength(1);
        expect(respuesta.data).toEqual([]);
        // Y el paginador sigue recibiendo los totales reales.
        expect(respuesta.pagination.totalItems).toBe(100);
        expect(respuesta.pagination.hasPreviousPage).toBe(true);
      });

      it('ordena por fecha y desempata por id en las dos consultas', async () => {
        const { repo, llamadas } = repoFalso({
          find: [paquetePublico('1', [0], [0])],
          count: [1],
        });

        await new PaquetesPublicoService(repo as never).findAllPublicSimple();

        // `creadoEn` tiene precisión de segundo: dos paquetes creados en la
        // misma importación empatan. Sin desempate, el reparto entre páginas
        // cambia entre peticiones y una fila sale dos veces o ninguna.
        const orden = { creadoEn: 'DESC', id: 'ASC' };
        expect(llamadas.find[0]).toMatchObject({ order: orden });
        // Y en la de datos, porque `IN` no conserva ningún orden.
        expect(llamadas.find[1]).toMatchObject({ order: orden });
      });
    });

    it('no ordena en su sitio: la colección original no se toca', async () => {
      const fila = paquetePublico('1', [3, 1, 2, 0], [1, 0]);
      const { repo } = repoFalso({ find: [fila] });
      const publico = new PaquetesPublicoService(repo as never);

      await publico.findAllPublicSimple();

      // El `[...x].sort()` del código es deliberado; si alguien lo cambia por
      // `x.sort()` estaría mutando la entidad que TypeORM acaba de devolver.
      expect(fila.imagenes.map((i) => i.orden)).toEqual([3, 1, 2, 0]);
    });
  });

  describe('findAllPaginated', () => {
    /**
     * Constructor de consultas falso que apunta **en qué orden** se le fue
     * pidiendo cada cosa.
     *
     * Aquí el orden es el fondo del asunto, no un detalle: lo que abarata este
     * listado es *cuándo* se unen las colecciones. Contar sin ellas y unirlas
     * después es justo lo que un refactor despistado desharía, así que la traza
     * se compara entera.
     */
    function qbFalso(opciones: { total?: number; ids?: string[] } = {}) {
      const traza: string[] = [];
      const condiciones: unknown[] = [];

      const qb: Record<string, unknown> = {
        clone: () => {
          traza.push('clone');
          return qb;
        },
        getCount: () => {
          traza.push('getCount');
          return Promise.resolve(opciones.total ?? 0);
        },
        getRawMany: () => {
          traza.push('getRawMany(ids)');
          return Promise.resolve(
            (opciones.ids ?? ['id-1']).map((id) => ({ id })),
          );
        },
        getMany: () => {
          traza.push('getMany(datos)');
          return Promise.resolve([]);
        },
        leftJoin: (relacion: string) => {
          traza.push(`leftJoin(${relacion})`);
          return qb;
        },
        leftJoinAndSelect: (relacion: string) => {
          traza.push(`leftJoinAndSelect(${relacion})`);
          return qb;
        },
        andWhere: (condicion: unknown) => {
          condiciones.push(condicion);
          return qb;
        },
        addOrderBy: (columna: string, direccion: string) => {
          traza.push(`addOrderBy(${columna} ${direccion})`);
          return qb;
        },
      };

      for (const metodo of [
        'distinct',
        'where',
        'orderBy',
        'skip',
        'take',
        'offset',
        'limit',
        'select',
        'addSelect',
        'groupBy',
      ]) {
        qb[metodo] = () => qb;
      }

      const repo = { createQueryBuilder: () => qb };
      return { repo, traza, condiciones };
    }

    it('cuenta antes de unir las colecciones, no después', async () => {
      const { repo, traza } = qbFalso({ total: 42 });
      const servicio = new ListadoPaquetesService(repo as never);

      await servicio.findAllPaginated({ page: 1, limit: 6 });

      // Lo que encarecía este listado: `COUNT(DISTINCT p.id)` sobre la unión de
      // `imagenes` y `mayoristas`. Contar no necesita las colecciones, pero
      // unirlas multiplica las filas que hay que recorrer para llegar al mismo
      // número.
      const posicionCount = traza.indexOf('getCount');
      const primerJoin = traza.findIndex((paso) =>
        paso.startsWith('leftJoin('),
      );

      expect(posicionCount).toBeGreaterThanOrEqual(0);
      expect(primerJoin).toBeGreaterThan(posicionCount);
    });

    it('nunca une `imagenes` para contar', async () => {
      const { repo, traza } = qbFalso({ total: 42 });
      const servicio = new ListadoPaquetesService(repo as never);

      await servicio.findAllPaginated({ page: 1, limit: 6 });

      // Ninguna entrada de `FILTROS_PERMITIDOS` ni la búsqueda general miran
      // `imagenes`: solo aparece en el `SELECT` final.
      const antesDeContar = traza.slice(0, traza.indexOf('getCount'));
      expect(antesDeContar.join(' ')).not.toContain('imagenes');
    });

    it('pide los ids de la página antes que sus datos', async () => {
      const { repo, traza } = qbFalso({ total: 42, ids: ['a', 'b'] });
      const servicio = new ListadoPaquetesService(repo as never);

      await servicio.findAllPaginated({ page: 1, limit: 6 });

      // Con `skip`/`take` sobre un `leftJoin` de colecciones, TypeORM arma una
      // tabla derivada con la unión entera para quedarse con unos pocos ids.
      // Pidiéndolos aparte, la consulta de ids no une nada.
      expect(traza.indexOf('getRawMany(ids)')).toBeLessThan(
        traza.indexOf('getMany(datos)'),
      );
    });

    it('acota la consulta de datos a los ids ya elegidos', async () => {
      const { repo, condiciones } = qbFalso({ total: 42, ids: ['a', 'b'] });
      const servicio = new ListadoPaquetesService(repo as never);

      await servicio.findAllPaginated({ page: 1, limit: 6 });

      // Sin este `IN` la segunda consulta devolvería el listado entero. Pasó de
      // verdad: la cláusula se ató solo a la última rama de un `OR` sin
      // paréntesis y la página trajo 100 filas en vez de 10.
      expect(condiciones).toContainEqual('p.id IN (:...idsDePagina)');
    });

    it('con la página vacía no lanza la segunda consulta', async () => {
      const { repo, traza } = qbFalso({ total: 0, ids: [] });
      const servicio = new ListadoPaquetesService(repo as never);

      const respuesta = await servicio.findAllPaginated({
        page: 9999,
        limit: 6,
      });

      // `IN ()` no es SQL válido, y además no hay nada que traer.
      expect(traza).not.toContain('getMany(datos)');
      expect(respuesta.data).toEqual([]);
      expect(respuesta.pagination.totalItems).toBe(0);
    });

    it('la respuesta vacía conserva la forma que pinta el paginador', async () => {
      const { repo } = qbFalso({ total: 120, ids: [] });
      const servicio = new ListadoPaquetesService(repo as never);

      // Aunque la página pedida esté fuera de rango, `totalItems` y el resto
      // siguen siendo los reales: el frontend dibuja el paginador con esto.
      await expect(
        servicio.findAllPaginated({ page: 50, limit: 6 }),
      ).resolves.toEqual({
        data: [],
        pagination: {
          currentPage: 50,
          totalPages: 20,
          totalItems: 120,
          itemsPerPage: 6,
          hasNextPage: false,
          hasPreviousPage: true,
        },
      });
    });

    it('desempata por `id` en la consulta que elige la página', async () => {
      const { repo, traza } = qbFalso({ total: 42 });
      const servicio = new ListadoPaquetesService(repo as never);

      await servicio.findAllPaginated({
        page: 1,
        limit: 6,
        sortBy: 'precio_total',
      } as never);

      // Con precios repetidos, un orden sin desempate reparte las filas de
      // forma distinta en cada consulta: una sale dos veces y otra no sale.
      //
      // Lo que hay que fijar es *dónde* se desempata. La consulta que decide
      // qué filas entran en la página es la de ids, así que el desempate tiene
      // que estar ahí; ponerlo solo en la de datos reordena la página pero no
      // cambia quién la compone, que es el fallo. Por eso se comprueba contra
      // la posición de `getRawMany`, no con un «se llamó en algún momento».
      const desempate = traza.indexOf('addOrderBy(p.id ASC)');
      const idsPedidos = traza.indexOf('getRawMany(ids)');

      expect(desempate).toBeGreaterThanOrEqual(0);
      expect(desempate).toBeLessThan(idsPedidos);
    });
  });
});
