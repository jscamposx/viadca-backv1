import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { Paquete } from '../entidades/paquete.entity';
import { PaqueteListDto } from '../dto/paquete-list.dto';
import {
  LIMITE_MAXIMO_POR_PAGINA,
  MAXIMO_SIN_PAGINAR,
  PaginatedResponse,
} from '../dto/pagination.dto';
import { PaquetesQueryDto } from '../dto/paquetes-query.dto';

/**
 * El listado paginado de administración.
 *
 * 152 líneas que eran más de un tercio del servicio de consultas, con sus dos
 * listas blancas y sus dos traductores de campo. Es la consulta más compleja
 * del módulo —filtros arbitrarios, join con mayoristas, ordenación— y lo único
 * que comparte con las demás es el repositorio.
 *
 * Las listas blancas se vienen con ella: son la única fuente de columnas
 * filtrables y ordenables, y separarlas del sitio donde se aplican es como se
 * acaba teniendo dos verdades.
 */
@Injectable()
export class ListadoPaquetesService {
  private readonly logger = new Logger(ListadoPaquetesService.name);

  constructor(
    @InjectRepository(Paquete)
    private readonly paqueteRepository: Repository<Paquete>,
  ) {}

  /**
   * Lista blanca de filtros: nombre que usa el frontend -> columna real.
   *
   * Es la ÚNICA fuente de columnas filtrables. Cualquier clave fuera de este
   * mapa se rechaza con 400; antes se interpolaba como `p.${campo}` dentro del
   * SQL, de modo que un query param arbitrario llegaba a la consulta.
   */
  private static readonly FILTROS_PERMITIDOS: Readonly<Record<string, string>> =
    {
      // Campos de paquete
      activo: 'p.activo',
      favorito: 'p.favorito',
      tipoAcceso: 'p.tipoAcceso',
      moneda: 'p.moneda',
      titulo: 'p.titulo',
      personas: 'p.personas',
      precio_total: 'p.precio_total',
      descuento: 'p.descuento',

      // Campos de mayorista (join)
      mayorista: 'mayoristas.nombre',
      mayoristaNombre: 'mayoristas.nombre',
      mayoristaId: 'mayoristas.id',
      tipoProducto: 'mayoristas.tipo_producto',
    };

  /** Lista blanca de ordenamientos. Refleja el `@IsIn` de `PaginationDto`. */
  private static readonly ORDENAMIENTOS_PERMITIDOS: Readonly<
    Record<string, string>
  > = {
    titulo: 'p.titulo',
    precio_total: 'p.precio_total',
    fecha_inicio: 'p.fecha_inicio',
    activo: 'p.activo',
    created_at: 'p.creadoEn',
  };

  async findAllPaginated(
    paginationDto: PaquetesQueryDto,
  ): Promise<PaginatedResponse<PaqueteListDto>> {
    const {
      page = 1,
      limit = 6,
      search,
      noPagination,
      sortBy = 'created_at',
      sortOrder = 'DESC',
      ...filtrosDinamicos // <-- Todo lo demás son filtros dinámicos
    } = paginationDto;
    const skip = (page - 1) * limit;

    // Los `join` se montan según quién los necesite, no por costumbre.
    //
    // **Medido** con 20.000 paquetes y 160.000 imágenes: el `COUNT` de este
    // listado tardaba **839 ms** con los tres `join` puestos y **4 ms** sin
    // ellos. Doscientas veces, y para devolver un único número.
    //
    // El motivo: contar no necesita las colecciones, pero unirlas multiplica
    // las filas intermedias que MySQL tiene que recorrer antes de aplicar el
    // `COUNT(DISTINCT p.id)` — ocho imágenes por paquete son ocho veces más
    // trabajo para llegar al mismo total.
    //
    //  - `imagenes` **nunca** hace falta para filtrar: ninguna entrada de
    //    `FILTROS_PERMITIDOS` ni la búsqueda general la mencionan. Solo aparece
    //    en el `SELECT` final, así que se une después de contar.
    //  - `mayoristas` sí puede hacer falta, porque cuatro filtros y la búsqueda
    //    general apuntan a sus columnas. Se une solo cuando toca, y la decisión
    //    sale de la propia lista blanca: si mañana se añade otro filtro sobre
    //    `mayoristas.*`, esto lo recoge sin tocar nada.
    const necesitaMayoristasParaFiltrar =
      (!!search && search.trim() !== '') ||
      Object.entries(filtrosDinamicos).some(
        ([clave, valor]) =>
          valor !== undefined &&
          valor !== null &&
          valor !== '' &&
          ListadoPaquetesService.FILTROS_PERMITIDOS[clave]?.startsWith(
            'mayoristas.',
          ),
      );

    const qb = this.paqueteRepository
      .createQueryBuilder('p')
      .where('p.eliminado_en IS NULL');

    if (necesitaMayoristasParaFiltrar) {
      qb.leftJoin('p.mayoristas', 'mayoristas');
    }

    // Filtro de búsqueda general.
    //
    // Los `OR` van dentro de `Brackets` a propósito. Sin ellos, TypeORM pega la
    // cadena tal cual y el `OR` se come las condiciones vecinas, porque `AND`
    // liga más fuerte: lo que se leía era
    //
    //   (eliminado_en IS NULL AND titulo LIKE x) OR codigoUrl LIKE x OR …
    //
    // Hasta ahora eso no colaba paquetes borrados de milagro: `eliminadoEn` es
    // `@DeleteDateColumn`, así que TypeORM añade por su cuenta un
    // `AND (eliminado_en IS NULL)` ya entre paréntesis, y ese es el que
    // sostenía el filtro. El `.where()` de arriba quedaba absorbido por el `OR`
    // y no pintaba nada.
    //
    // Se arregla porque es una trampa: cualquier condición que se añada después
    // cae dentro del `OR` y deja de aplicarse. Pasó al paginar por ids —el
    // `IN (…)` se ataba solo a la última rama y la página devolvía el listado
    // entero—, y volvería a pasar con el siguiente filtro que alguien añada.
    if (search && search.trim() !== '') {
      const s = `%${search.trim().toLowerCase()}%`;
      qb.andWhere(
        new Brackets((bb) =>
          bb
            .where('LOWER(p.titulo) LIKE :s', { s })
            .orWhere('LOWER(p.codigoUrl) LIKE :s', { s })
            .orWhere('LOWER(mayoristas.nombre) LIKE :s', { s })
            .orWhere('LOWER(mayoristas.tipo_producto) LIKE :s', { s }),
        ),
      );
    }

    // 🔥 APLICAR FILTROS DINÁMICOS
    // Excluir parámetros de control (page, limit, search, noPagination, sortBy, sortOrder)
    const filtrosAplicables = Object.entries(filtrosDinamicos).filter(
      ([key]) =>
        ![
          'page',
          'limit',
          'search',
          'noPagination',
          'sortBy',
          'sortOrder',
        ].includes(key),
    );

    filtrosAplicables.forEach(([key, value], indice) => {
      if (value === undefined || value === null || value === '') return;

      // Mapeo de campos del frontend a campos de la base de datos.
      // Lanza 400 si la clave no está en la lista blanca.
      const campoMapeado = this.mapearCampoFiltro(key);

      // El nombre del placeholder se genera aquí y nunca proviene de la
      // entrada: así la clave del query param no toca el texto del SQL.
      const param = `filtro_${indice}`;

      // Transformar string a boolean si es necesario
      let valorTransformado = value;
      if (value === 'true') valorTransformado = true;
      if (value === 'false') valorTransformado = false;

      // Si el valor es booleano
      if (typeof valorTransformado === 'boolean') {
        qb.andWhere(`${campoMapeado} = :${param}`, {
          [param]: valorTransformado,
        });
      }
      // Si es un filtro de texto (like para nombres, etc.)
      else if (key === 'mayorista' || key.includes('nombre')) {
        const likeValue = `%${String(valorTransformado).toLowerCase()}%`;
        qb.andWhere(`LOWER(${campoMapeado}) LIKE :${param}`, {
          [param]: likeValue,
        });
      }
      // Filtro exacto (para enums, moneda, etc.)
      else {
        qb.andWhere(`${campoMapeado} = :${param}`, {
          [param]: valorTransformado,
        });
      }
    });

    const total = await qb.clone().distinct(true).getCount();

    // El techo se comprueba aquí, entre contar y traer: la consulta de conteo ya
    // se ha hecho, así que no cuesta una consulta extra, y cortar en este punto
    // evita cargar las filas en memoria, que es justo lo que se quiere impedir.
    if (noPagination && total > MAXIMO_SIN_PAGINAR) {
      throw new BadRequestException(
        `El listado tiene ${total} elementos y 'noPagination' admite hasta ` +
          `${MAXIMO_SIN_PAGINAR}. Usa 'page' y 'limit' (máximo ` +
          `${LIMITE_MAXIMO_POR_PAGINA} por página) o afina los filtros.`,
      );
    }

    // Ordenamiento: la dirección se normaliza aquí además del `@IsIn` del DTO,
    // porque TypeORM la interpola en el SQL tal cual.
    const sortColumn = this.mapearCampoOrdenamiento(sortBy);
    const sortDirection =
      String(sortOrder).toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

    // Primero los ids de la página, y solo después sus datos.
    //
    // **Por qué, medido.** Con `skip`/`take` sobre un `leftJoin` de colecciones,
    // TypeORM no puede paginar en la consulta principal —una fila por imagen
    // daría seis imágenes, no seis paquetes—, así que arma una tabla derivada
    // con **la unión entera** y aplica `DISTINCT … LIMIT 6` encima. Con 20.000
    // paquetes eso significa materializar unas 160.000 filas, `contenido`
    // (`mediumtext`) incluido, para quedarse con seis ids.
    //
    // Pidiendo los ids aparte el trabajo se reparte en dos consultas baratas:
    // la de ids no une ninguna colección, y la de datos ya sabe qué seis filas
    // quiere. Las cinco ordenaciones permitidas apuntan todas a `p.*`, así que
    // ordenar aquí no necesita ningún `join`.
    const qbIds = qb
      .clone()
      .select('p.id', 'id')
      // La columna de orden entra en el SELECT porque MySQL rechaza un
      // `ORDER BY` sobre algo que no está en la lista cuando hay `DISTINCT`.
      .addSelect(sortColumn, 'orden')
      .orderBy(sortColumn, sortDirection)
      // Desempate por `id`. Sin él, dos filas con el mismo valor de orden
      // —mismo precio, mismo título— pueden repartirse entre páginas de forma
      // distinta en cada consulta, y entonces una fila sale dos veces o no sale
      // ninguna. TypeORM lo añadía solo en su subconsulta de ids; aquí hay que
      // ponerlo a mano.
      .addOrderBy('p.id', 'ASC');

    // El `DISTINCT` solo hace falta cuando `mayoristas` está unida: es la única
    // que multiplica filas, y sin ella no hay duplicados que quitar.
    if (necesitaMayoristasParaFiltrar) {
      qbIds.distinct(true);
    }

    if (!noPagination) {
      qbIds.offset(skip).limit(limit);
    }

    const idsDePagina = (await qbIds.getRawMany<{ id: string }>()).map(
      (fila) => fila.id,
    );

    if (idsDePagina.length === 0) {
      return this.respuestaVacia(total, page, limit, noPagination);
    }

    // Ahora sí se unen las colecciones que van en la respuesta. `mayoristas`
    // puede estar unida ya, si hizo falta para filtrar; unirla dos veces con el
    // mismo alias hace que TypeORM falle, así que se comprueba.
    if (!necesitaMayoristasParaFiltrar) {
      qb.leftJoin('p.mayoristas', 'mayoristas');
    }
    qb.leftJoin('p.imagenes', 'imagenes');

    const qbSelect = qb.select([
      'p.id',
      'p.codigoUrl',
      'p.titulo',
      'p.activo',
      'p.precio_total',
      'p.personas',
      'p.moneda',
      'p.favorito',
      'p.creadoEn',
      'imagenes.id',
      'imagenes.orden',
      'imagenes.tipo',
      'imagenes.contenido',
      'imagenes.cloudinary_public_id',
      'imagenes.cloudinary_url',
      'mayoristas.id',
      'mayoristas.nombre',
      'mayoristas.tipo_producto',
    ]);

    // Acotado a los ids ya elegidos. El `ORDER BY` se repite porque `IN` no
    // conserva ningún orden: sin él, la página saldría barajada.
    qbSelect
      .andWhere('p.id IN (:...idsDePagina)', { idsDePagina })
      .orderBy(sortColumn, sortDirection)
      .addOrderBy('p.id', 'ASC');

    const paquetes = await qbSelect.getMany();

    const paquetesTransformados = paquetes.map((paquete) => {
      const imagenesOrdenadas = [...(paquete.imagenes || [])].sort(
        (a, b) => a.orden - b.orden,
      );
      const primeraImagen = imagenesOrdenadas[0] || null;

      return {
        id: paquete.id,
        primera_imagen: primeraImagen ? primeraImagen.contenido : null,
        url: paquete.codigoUrl,
        titulo: paquete.titulo,
        mayoristas: paquete.mayoristas || [],
        activo: paquete.activo,
        precio_total: Number(paquete.precio_total),
        moneda: paquete.moneda,
        favorito: paquete.favorito,
        personas: paquete.personas ?? null,
      } as PaqueteListDto;
    });

    const totalPages = noPagination ? 1 : Math.ceil(total / limit) || 1;

    return {
      data: paquetesTransformados,
      pagination: {
        currentPage: noPagination ? 1 : page,
        totalPages,
        totalItems: total,
        itemsPerPage: noPagination ? total : limit,
        hasNextPage: noPagination ? false : page < totalPages,
        hasPreviousPage: noPagination ? false : page > 1,
      },
    };
  }

  /**
   * La misma envoltura de paginación, con `data` vacío.
   *
   * Cuando la página no tiene ni un id, la segunda consulta no se lanza: un
   * `IN ()` vacío es SQL inválido, y además no hay nada que traer. La forma de
   * la respuesta tiene que seguir siendo idéntica, incluidos `totalItems` y
   * `hasPreviousPage`, porque el frontend pinta el paginador con ella.
   */
  private respuestaVacia(
    total: number,
    page: number,
    limit: number,
    noPagination?: boolean,
  ): PaginatedResponse<PaqueteListDto> {
    const totalPages = noPagination ? 1 : Math.ceil(total / limit) || 1;

    return {
      data: [],
      pagination: {
        currentPage: noPagination ? 1 : page,
        totalPages,
        totalItems: total,
        itemsPerPage: noPagination ? total : limit,
        hasNextPage: noPagination ? false : page < totalPages,
        hasPreviousPage: noPagination ? false : page > 1,
      },
    };
  }

  private mapearCampoFiltro(campo: string): string {
    const columna = ListadoPaquetesService.FILTROS_PERMITIDOS[campo];

    if (!columna) {
      throw new BadRequestException(`Filtro no permitido: ${campo}`);
    }

    return columna;
  }

  private mapearCampoOrdenamiento(campo: string): string {
    const columna = ListadoPaquetesService.ORDENAMIENTOS_PERMITIDOS[campo];

    if (!columna) {
      throw new BadRequestException(`Ordenamiento no permitido: ${campo}`);
    }

    return columna;
  }
}
