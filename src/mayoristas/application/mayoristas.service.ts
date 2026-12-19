import { Injectable, NotFoundException } from '@nestjs/common';
import { Mayoristas } from '../../entities/mayoristas.entity';
import { ResultadoPaginado } from '@shared/dto/resultado-paginado';
import { ClaveDuplicadaError } from '../domain/clave-duplicada.error';
import { clavesCandidatas, clavesDeRespaldo } from '../domain/generador-clave';
import { MayoristaRepositoryPort } from '../domain/mayorista.repository.port';
import { CreateMayoristaDto } from '../presentation/dto/create-mayorista.dto';
import { MayoristasQueryDto } from '../presentation/dto/mayoristas-query.dto';
import { UpdateMayoristaDto } from '../presentation/dto/update-mayorista.dto';

/**
 * Casos de uso de mayoristas.
 *
 * Ya no extiende `SoftDeleteService` ni toca `Repository<Mayoristas>`: todo
 * pasa por el puerto. El generador de claves es una función pura del dominio,
 * y aquí solo se decide cuál de las candidatas está libre.
 */
@Injectable()
export class MayoristasService {
  constructor(private readonly repositorio: MayoristaRepositoryPort) {}

  /**
   * Primera clave libre.
   *
   * Antes esto recorría las candidatas con un `findOne` por cada una, en serie:
   * hasta 31 viajes a la base de datos para dar de alta un mayorista. Ahora son
   * dos consultas en el peor caso, y una en el habitual. El orden de
   * preferencia se respeta igual, así que la clave resultante es la misma.
   */
  private async claveLibre(
    nombre: string,
    tipoProducto: string,
  ): Promise<string> {
    const candidatas = clavesCandidatas(nombre, tipoProducto);
    const enUso = await this.repositorio.clavesEnUso(candidatas);

    const libre = candidatas.find((clave) => !enUso.has(clave));
    if (libre) {
      return libre;
    }

    // Todas ocupadas: se prueban las de respaldo sobre la primera candidata.
    const respaldo = clavesDeRespaldo(candidatas[0]);
    const respaldoEnUso = await this.repositorio.clavesEnUso(respaldo);

    // La última lleva timestamp, así que siempre queda una: el `??` es para el
    // compilador, no para un caso real.
    return respaldo.find((clave) => !respaldoEnUso.has(clave)) ?? respaldo[2];
  }

  /**
   * Reintenta **solo** ante un choque de claves.
   *
   * El código anterior envolvía el `save` en un `catch (e)` sin mirar qué
   * error era: una caída de conexión o un `NOT NULL` violado disparaban el
   * reintento igual, y el error real se perdía al fallar la segunda vez.
   */
  private async conReintentoPorClave(
    nombre: string,
    tipoProducto: string,
    guardar: (clave: string) => Promise<Mayoristas>,
  ): Promise<Mayoristas> {
    const clave = await this.claveLibre(nombre, tipoProducto);

    try {
      return await guardar(clave);
    } catch (error) {
      if (!(error instanceof ClaveDuplicadaError)) {
        throw error;
      }

      // Alguien tomó la clave entre la comprobación y el guardado. La de
      // respaldo con timestamp no puede chocar.
      return guardar(clavesDeRespaldo(clave)[2]);
    }
  }

  create(dto: CreateMayoristaDto): Promise<Mayoristas> {
    return this.conReintentoPorClave(dto.nombre, dto.tipo_producto, (clave) =>
      this.repositorio.crear({ ...dto, clave }),
    );
  }

  findAll(): Promise<Mayoristas[]> {
    return this.repositorio.buscarTodos();
  }

  findAllPaginated(
    consulta: MayoristasQueryDto,
  ): Promise<ResultadoPaginado<Mayoristas>> {
    return this.repositorio.buscarPaginado(consulta);
  }

  getMayoristasStats() {
    return this.repositorio.estadisticas();
  }

  findByIds(ids: string[]): Promise<Mayoristas[]> {
    return this.repositorio.buscarPorIds(ids);
  }

  async findOne(id: string): Promise<Mayoristas> {
    const mayorista = await this.repositorio.buscarPorId(id);

    if (!mayorista) {
      throw new NotFoundException(`Mayorista con ID "${id}" no encontrado.`);
    }

    return mayorista;
  }

  /**
   * Si cambian el nombre o el tipo de producto, la clave se regenera, porque
   * deriva de ambos. Es el comportamiento que ya había.
   */
  async update(id: string, dto: UpdateMayoristaDto): Promise<Mayoristas> {
    const actual = await this.findOne(id);
    const cambiaLaClave = Boolean(dto.nombre || dto.tipo_producto);

    if (!cambiaLaClave) {
      return this.repositorio.actualizar(id, dto);
    }

    return this.conReintentoPorClave(
      dto.nombre || actual.nombre,
      dto.tipo_producto || actual.tipo_producto,
      (clave) => this.repositorio.actualizar(id, { ...dto, clave }),
    );
  }

  softDelete(id: string): Promise<boolean> {
    return this.repositorio.eliminarSuave(id);
  }

  restore(id: string): Promise<boolean> {
    return this.repositorio.restaurar(id);
  }

  findDeleted(): Promise<Mayoristas[]> {
    return this.repositorio.buscarEliminados();
  }

  hardDelete(id: string): Promise<boolean> {
    return this.repositorio.eliminarDefinitivo(id);
  }

  async remove(id: string): Promise<void> {
    await this.softDelete(id);
  }
}
