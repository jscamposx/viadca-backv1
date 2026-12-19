import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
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

    const qb = this.paqueteRepository
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.imagenes', 'imagenes')
      .leftJoinAndSelect('p.mayoristas', 'mayoristas')
      .where('p.eliminado_en IS NULL');

    // Filtro de búsqueda general
    if (search && search.trim() !== '') {
      const s = `%${search.trim().toLowerCase()}%`;
      qb.andWhere(
        'LOWER(p.titulo) LIKE :s OR LOWER(p.codigoUrl) LIKE :s OR LOWER(mayoristas.nombre) LIKE :s OR LOWER(mayoristas.tipo_producto) LIKE :s',
        { s },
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

    // Aplicar ordenamiento dinámico
    const sortColumn = this.mapearCampoOrdenamiento(sortBy);
    // La dirección se normaliza aquí además del `@IsIn` del DTO: TypeORM la
    // interpola en el SQL tal cual.
    const sortDirection =
      String(sortOrder).toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
    qbSelect.orderBy(sortColumn, sortDirection);

    // Aplicar paginación solo si noPagination no está activo
    if (!noPagination) {
      qbSelect.skip(skip).take(limit);
    }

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
