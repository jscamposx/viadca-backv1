import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';
import { Mayoristas } from '../../entities/mayoristas.entity';
import { ResultadoPaginado } from '@shared/dto/resultado-paginado';
import { ClaveDuplicadaError } from '../domain/clave-duplicada.error';
import { MayoristaRepositoryPort } from '../domain/mayorista.repository.port';
import { CreateMayoristaDto } from '../presentation/dto/create-mayorista.dto';
import { MayoristasQueryDto } from '../presentation/dto/mayoristas-query.dto';
import { UpdateMayoristaDto } from '../presentation/dto/update-mayorista.dto';

/** Código de clave duplicada en MySQL. */
const MYSQL_DUPLICADO = 'ER_DUP_ENTRY';

/**
 * Lista blanca de filtros: nombre que usa el frontend -> columna real.
 *
 * Cualquier clave fuera de este mapa se rechaza con 400. Vive aquí, y no en el
 * caso de uso, porque los valores **son** nombres de columna: es justo lo que
 * esta capa debe saber y las otras no.
 */
const FILTROS_PERMITIDOS: Readonly<Record<string, string>> = {
  nombre: 'm.nombre',
  tipoProducto: 'm.tipo_producto',
  clave: 'm.clave',
};

const PARAMETROS_DE_CONTROL = [
  'page',
  'limit',
  'search',
  'noPagination',
  'sortBy',
  'sortOrder',
];

@Injectable()
export class TypeormMayoristasRepository extends MayoristaRepositoryPort {
  constructor(
    @InjectRepository(Mayoristas)
    private readonly repo: Repository<Mayoristas>,
  ) {
    super();
  }

  buscarTodos(): Promise<Mayoristas[]> {
    return this.repo.find();
  }

  buscarPorId(id: string): Promise<Mayoristas | null> {
    return this.repo.findOneBy({ id });
  }

  buscarPorIds(ids: string[]): Promise<Mayoristas[]> {
    return this.repo.findBy({ id: In(ids) });
  }

  /**
   * Una sola consulta para todas las candidatas.
   *
   * Sustituye al bucle que hacía un `findOne` por candidata, en serie: hasta 31
   * idas y vueltas a la base de datos por cada alta de mayorista.
   */
  async clavesEnUso(candidatas: string[]): Promise<Set<string>> {
    if (candidatas.length === 0) {
      return new Set();
    }

    const filas = await this.repo.find({
      // `withDeleted` a propósito: la columna `clave` es única en la tabla, así
      // que una fila borrada lógicamente sigue ocupando su clave. Sin esto, el
      // generador propondría una clave que el INSERT rechazaría.
      withDeleted: true,
      where: { clave: In(candidatas) },
      select: { clave: true },
    });

    return new Set(filas.map((fila) => fila.clave));
  }

  async crear(datos: CreateMayoristaDto & { clave: string }) {
    return this.guardarTraduciendoDuplicado(
      this.repo.create(datos),
      datos.clave,
    );
  }

  async actualizar(id: string, datos: UpdateMayoristaDto & { clave?: string }) {
    const existente = await this.repo.findOneByOrFail({ id });

    return this.guardarTraduciendoDuplicado(
      this.repo.merge(existente, datos),
      datos.clave ?? existente.clave,
    );
  }

  /**
   * Traduce el error del driver a `ClaveDuplicadaError` y deja pasar el resto.
   *
   * Es lo que permite que el caso de uso reintente solo ante un choque de
   * claves, en vez de ante cualquier excepción como hacía antes.
   */
  private async guardarTraduciendoDuplicado(
    entidad: Mayoristas,
    clave: string,
  ): Promise<Mayoristas> {
    try {
      return await this.repo.save(entidad);
    } catch (error) {
      const codigo = (error as { code?: string; errno?: number }).code;
      const errno = (error as { errno?: number }).errno;

      if (codigo === MYSQL_DUPLICADO || errno === 1062) {
        throw new ClaveDuplicadaError(clave);
      }

      throw error;
    }
  }

  async buscarPaginado(
    consulta: MayoristasQueryDto,
  ): Promise<ResultadoPaginado<Mayoristas>> {
    const { page = 1, limit = 6, search, noPagination, ...filtros } = consulta;

    const qb = this.repo
      .createQueryBuilder('m')
      .where('m.eliminado_en IS NULL');

    if (search && search.trim() !== '') {
      const s = `%${search.trim().toLowerCase()}%`;
      qb.andWhere(
        '(LOWER(m.nombre) LIKE :s OR LOWER(m.tipo_producto) LIKE :s' +
          ' OR LOWER(m.clave) LIKE :s)',
        { s },
      );
    }

    Object.entries(filtros)
      .filter(([clave]) => !PARAMETROS_DE_CONTROL.includes(clave))
      .forEach(([clave, valor], indice) => {
        if (valor === undefined || valor === null || valor === '') {
          return;
        }

        const columna = this.mapearCampoFiltro(clave);

        // El nombre del placeholder se genera aquí, nunca viene de la entrada.
        const param = `filtro_${indice}`;

        // Los tres filtros de mayoristas son de texto (nombre, tipoProducto y
        // clave), así que todos van por LIKE. La rama de booleanos que había
        // antes era código muerto para este recurso y se ha quitado: si se
        // añade un filtro booleano habrá que tratarlo aquí explícitamente.
        qb.andWhere(`LOWER(${columna}) LIKE :${param}`, {
          [param]: `%${String(valor).toLowerCase()}%`,
        });
      });

    const total = await qb.clone().getCount();

    qb.orderBy('m.creadoEn', 'DESC');

    if (!noPagination) {
      qb.skip((page - 1) * limit).take(limit);
    }

    const filas = await qb.getMany();
    const totalPages = noPagination ? 1 : Math.ceil(total / limit) || 1;

    return {
      data: filas,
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
    const columna = FILTROS_PERMITIDOS[campo];

    if (!columna) {
      throw new BadRequestException(`Filtro no permitido: ${campo}`);
    }

    return columna;
  }

  async estadisticas() {
    // `IsNull()` en lugar del `{ eliminadoEn: null } as any` que había: el
    // `as any` tapaba que TypeORM no acepta `null` directo en un `where`
    // tipado, y con él un cambio de nombre de propiedad pasaría sin aviso.
    const total = await this.repo.count({ where: { eliminadoEn: IsNull() } });

    const raw = await this.repo
      .createQueryBuilder('m')
      .select('COUNT(DISTINCT m.tipo_producto)', 'count')
      .where('m.eliminado_en IS NULL')
      .getRawOne<{ count: string }>();

    return {
      total,
      mayoristas: total,
      tipos: Number(raw?.count || 0),
    };
  }

  async eliminarSuave(id: string): Promise<boolean> {
    const resultado = await this.repo.softDelete(id);
    return (resultado.affected || 0) > 0;
  }

  async restaurar(id: string): Promise<boolean> {
    const resultado = await this.repo.restore(id);
    return (resultado.affected || 0) > 0;
  }

  buscarEliminados(): Promise<Mayoristas[]> {
    return this.repo.find({
      withDeleted: true,
      where: { eliminadoEn: Not(IsNull()) },
    });
  }

  async eliminarDefinitivo(id: string): Promise<boolean> {
    const mayorista = await this.repo.findOne({
      where: { id },
      relations: ['paquetes'],
    });

    if (!mayorista) {
      return false;
    }

    // Hay que soltar la relación antes de borrar: la tabla intermedia tiene FK
    // a esta fila.
    if (mayorista.paquetes && mayorista.paquetes.length > 0) {
      mayorista.paquetes = [];
      await this.repo.save(mayorista);
    }

    const resultado = await this.repo.delete(id);
    return (resultado.affected || 0) > 0;
  }
}
