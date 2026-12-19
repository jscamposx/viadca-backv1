import { NotFoundException } from '@nestjs/common';
import { MayoristasService } from '../src/mayoristas/application/mayoristas.service';
import { ClaveDuplicadaError } from '../src/mayoristas/domain/clave-duplicada.error';
import { MayoristaRepositoryPort } from '../src/mayoristas/domain/mayorista.repository.port';
import { Mayoristas } from '../src/entities/mayoristas.entity';

/**
 * Lo que estas pruebas demuestran, y antes no se podía comprobar sin una base
 * de datos real:
 *
 *  - cuántas consultas hacen falta para dar de alta un mayorista (una, no 31);
 *  - que el reintento solo salta ante un choque de claves, no ante cualquier
 *    error, que es lo que hacía el `catch (e)` anterior.
 */

class RepositorioFalso extends MayoristaRepositoryPort {
  /** Claves que la "base de datos" ya tiene. */
  ocupadas = new Set<string>();

  /** Cuántas veces se ha consultado: la medida que importa aquí. */
  consultasDeClaves = 0;

  /** Errores que `crear`/`actualizar` lanzarán, en orden. */
  erroresAlGuardar: Error[] = [];

  guardadas: string[] = [];

  clavesEnUso(candidatas: string[]): Promise<Set<string>> {
    this.consultasDeClaves += 1;

    return Promise.resolve(
      new Set(candidatas.filter((clave) => this.ocupadas.has(clave))),
    );
  }

  crear(datos: { clave: string }): Promise<Mayoristas> {
    const error = this.erroresAlGuardar.shift();
    if (error) {
      return Promise.reject(error);
    }

    this.guardadas.push(datos.clave);
    return Promise.resolve({ ...datos } as Mayoristas);
  }

  actualizar(_id: string, datos: { clave?: string }): Promise<Mayoristas> {
    const error = this.erroresAlGuardar.shift();
    if (error) {
      return Promise.reject(error);
    }

    this.guardadas.push(datos.clave ?? '(sin clave)');
    return Promise.resolve({ ...datos } as Mayoristas);
  }

  buscarPorId(id: string): Promise<Mayoristas | null> {
    return Promise.resolve(
      id === 'existe'
        ? ({ id, nombre: 'Sol Luna', tipo_producto: 'Aéreo' } as Mayoristas)
        : null,
    );
  }

  buscarTodos = () => Promise.resolve([]);
  buscarPorIds = () => Promise.resolve([]);
  buscarPaginado = () => Promise.resolve({} as never);
  estadisticas = () => Promise.resolve({ total: 0, mayoristas: 0, tipos: 0 });
  eliminarSuave = () => Promise.resolve(true);
  restaurar = () => Promise.resolve(true);
  buscarEliminados = () => Promise.resolve([]);
  eliminarDefinitivo = () => Promise.resolve(true);
}

const ALTA = { nombre: 'Viajes Mundo', tipo_producto: 'Terrestre' } as never;

/**
 * El año sale de la fecha real, igual que en el generador. Escribirlo fijo
 * dejaría unas pruebas que pasan hoy y fallan el 1 de enero.
 */
const ANIO = new Date().getFullYear();

describe('MayoristasService', () => {
  let repo: RepositorioFalso;
  let service: MayoristasService;

  beforeEach(() => {
    repo = new RepositorioFalso();
    service = new MayoristasService(repo);
  });

  describe('generación de la clave', () => {
    it('consulta la base de datos UNA vez, no una por candidata', async () => {
      await service.create(ALTA);

      // El código anterior hacía un `findOne` por candidata, en serie: hasta 31
      // viajes para un solo alta.
      expect(repo.consultasDeClaves).toBe(1);
    });

    it('usa la primera candidata cuando está libre', async () => {
      await service.create(ALTA);

      expect(repo.guardadas).toEqual([`VIMUTE${ANIO}`]);
    });

    it('salta a la siguiente candidata si la primera está ocupada', async () => {
      repo.ocupadas.add(`VIMUTE${ANIO}`);

      await service.create(ALTA);

      expect(repo.guardadas[0]).not.toBe(`VIMUTE${ANIO}`);
      expect(repo.consultasDeClaves).toBe(1);
    });

    it('recurre a las de respaldo si TODAS están ocupadas', async () => {
      // Se ocupan las 27 candidatas de golpe.
      repo.clavesEnUso = (candidatas) => {
        repo.consultasDeClaves += 1;
        // Solo la primera llamada (las candidatas) devuelve todo ocupado.
        return Promise.resolve(
          repo.consultasDeClaves === 1 ? new Set(candidatas) : new Set(),
        );
      };

      await service.create(ALTA);

      // Dos consultas en el peor caso: candidatas y respaldos.
      expect(repo.consultasDeClaves).toBe(2);
      expect(repo.guardadas[0]).toMatch(new RegExp(`^VIMUTE${ANIO}\\d+$`));
    });
  });

  describe('reintento ante choque de claves', () => {
    it('reintenta con una clave con timestamp', async () => {
      repo.erroresAlGuardar = [new ClaveDuplicadaError(`VIMUTE${ANIO}`)];

      await service.create(ALTA);

      expect(repo.guardadas).toHaveLength(1);
      expect(repo.guardadas[0]).toMatch(new RegExp(`^VIMUTE${ANIO}\\d+$`));
    });

    it('NO reintenta ante otros errores, los deja pasar', async () => {
      // Este es el fallo que tenía el `catch (e)`: una caída de conexión se
      // trataba como un choque de claves, se reintentaba, y el error real se
      // perdía al fallar la segunda vez.
      const caida = new Error('ECONNREFUSED');
      repo.erroresAlGuardar = [caida];

      await expect(service.create(ALTA)).rejects.toThrow('ECONNREFUSED');
      expect(repo.guardadas).toHaveLength(0);
    });
  });

  describe('update', () => {
    it('regenera la clave si cambia el nombre', async () => {
      await service.update('existe', { nombre: 'Otro Nombre' } as never);

      expect(repo.guardadas[0]).toBe(`OTNOAÉ${ANIO}`);
    });

    it('no toca la clave si no cambian nombre ni tipo', async () => {
      await service.update('existe', { notas: 'algo' } as never);

      expect(repo.consultasDeClaves).toBe(0);
      expect(repo.guardadas).toEqual(['(sin clave)']);
    });

    it('404 si el mayorista no existe', async () => {
      await expect(service.update('no-existe', {} as never)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('findOne', () => {
    it('404 con el id en el mensaje', async () => {
      await expect(service.findOne('no-existe')).rejects.toThrow(
        'Mayorista con ID "no-existe" no encontrado.',
      );
    });
  });
});
