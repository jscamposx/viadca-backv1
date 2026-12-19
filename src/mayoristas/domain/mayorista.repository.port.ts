import { Mayoristas } from '../../entities/mayoristas.entity';
import { CreateMayoristaDto } from '../presentation/dto/create-mayorista.dto';
import { MayoristasQueryDto } from '../presentation/dto/mayoristas-query.dto';
import { UpdateMayoristaDto } from '../presentation/dto/update-mayorista.dto';
import { ResultadoPaginado } from '@shared/dto/resultado-paginado';

/**
 * Puerto de persistencia de mayoristas.
 *
 * Una decisión que conviene dejar escrita: aquí el puerto devuelve la entidad
 * `Mayoristas`, no un tipo de dominio propio. En `contacto` sí se introdujo uno
 * (`DatosContacto`) porque allí las columnas se llaman distinto que los campos
 * de la API y la Fase 1 renombra la tabla. En mayoristas la entidad **es** lo
 * que el controlador devuelve tal cual por HTTP: interponer un tipo paralelo
 * obligaría a mapear diez campos y cualquier olvido cambiaría la respuesta del
 * endpoint sin que nada avisara. El valor de este módulo estaba en sacar el
 * generador de claves, no en duplicar la forma del registro.
 */
export abstract class MayoristaRepositoryPort {
  abstract buscarTodos(): Promise<Mayoristas[]>;

  abstract buscarPaginado(
    consulta: MayoristasQueryDto,
  ): Promise<ResultadoPaginado<Mayoristas>>;

  abstract buscarPorId(id: string): Promise<Mayoristas | null>;

  abstract buscarPorIds(ids: string[]): Promise<Mayoristas[]>;

  /**
   * De las claves dadas, las que ya están en uso.
   *
   * Es la operación que sustituye a las hasta 31 consultas en serie del
   * generador anterior: una sola consulta, y el caso de uso elige la primera
   * libre respetando el orden de preferencia.
   */
  abstract clavesEnUso(candidatas: string[]): Promise<Set<string>>;

  abstract crear(
    datos: CreateMayoristaDto & { clave: string },
  ): Promise<Mayoristas>;

  abstract actualizar(
    id: string,
    datos: UpdateMayoristaDto & { clave?: string },
  ): Promise<Mayoristas>;

  abstract estadisticas(): Promise<{
    total: number;
    mayoristas: number;
    tipos: number;
  }>;

  // Borrado lógico. Vivía en `SoftDeleteService`, que recibe un
  // `Repository<T>` de TypeORM: una clase base que ata la capa de aplicación al
  // ORM. Al pasar por el puerto, el caso de uso deja de heredarla.
  abstract eliminarSuave(id: string): Promise<boolean>;
  abstract restaurar(id: string): Promise<boolean>;
  abstract buscarEliminados(): Promise<Mayoristas[]>;

  /** Limpia la relación con paquetes antes de borrar físicamente. */
  abstract eliminarDefinitivo(id: string): Promise<boolean>;
}
