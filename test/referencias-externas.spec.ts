import { NotFoundException } from '@nestjs/common';
import { ObjectLiteral, Repository } from 'typeorm';
import { Mayoristas } from '../src/entities/mayoristas.entity';
import { Usuario } from '../src/entities/usuario.entity';
import { TypeormReferenciasExternasRepository } from '../src/paquetes/infrastructure/typeorm-referencias-externas.repository';

/**
 * Lo que se comprueba aquí es la **asimetría de errores** entre mayoristas y
 * usuarios, que el refactor conserva a propósito.
 *
 * Estaba repartida entre `findMayoristasByIds` y dos bloques de `create` y
 * `update`, así que no se veía que fueran reglas distintas ni por qué.
 */

const repoFalso = <T extends ObjectLiteral>(filas: T[]) =>
  ({
    findBy: jest.fn().mockResolvedValue(filas),
    find: jest.fn().mockResolvedValue(filas),
  }) as unknown as Repository<T>;

const crear = (mayoristas: unknown[], usuarios: unknown[]) =>
  new TypeormReferenciasExternasRepository(
    repoFalso(mayoristas as Mayoristas[]),
    repoFalso(usuarios as Usuario[]),
  );

describe('buscarMayoristasPorIds', () => {
  it('devuelve los encontrados cuando están todos', async () => {
    const repo = crear([{ id: 'a' }, { id: 'b' }], []);

    await expect(repo.buscarMayoristasPorIds(['a', 'b'])).resolves.toHaveLength(
      2,
    );
  });

  it('LANZA si falta alguno: un paquete sin su mayorista no se puede vender', async () => {
    const repo = crear([{ id: 'a' }], []);

    await expect(repo.buscarMayoristasPorIds(['a', 'b'])).rejects.toThrow(
      NotFoundException,
    );
  });

  it('conserva el mensaje literal, que llega al cliente', async () => {
    const repo = crear([], []);

    await expect(repo.buscarMayoristasPorIds(['x'])).rejects.toThrow(
      'Uno o más mayoristas no fueron encontrados.',
    );
  });

  it.each([[[]], [null], [undefined]])(
    'con %p devuelve [] sin consultar',
    async (ids) => {
      const repo = crear([], []);

      await expect(
        repo.buscarMayoristasPorIds(ids as unknown as string[]),
      ).resolves.toEqual([]);
    },
  );
});

describe('buscarUsuariosPorIds', () => {
  it('devuelve los encontrados cuando están todos', async () => {
    const repo = crear([], [{ id: 'u1' }, { id: 'u2' }]);

    await expect(repo.buscarUsuariosPorIds(['u1', 'u2'])).resolves.toHaveLength(
      2,
    );
  });

  it('NO lanza si falta alguno: devuelve los que haya', async () => {
    // La asimetría con los mayoristas es deliberada y viene del código
    // original: que un usuario autorizado se haya dado de baja no debe impedir
    // guardar el paquete.
    const repo = crear([], [{ id: 'u1' }]);

    await expect(repo.buscarUsuariosPorIds(['u1', 'u2'])).resolves.toEqual([
      { id: 'u1' },
    ]);
  });

  it('avisa en el log cuando falta alguno', async () => {
    const repo = crear([], [{ id: 'u1' }]);
    const aviso = jest
      .spyOn(repo['logger'], 'warn')
      .mockImplementation(() => undefined);

    await repo.buscarUsuariosPorIds(['u1', 'u2']);

    expect(aviso).toHaveBeenCalledWith(
      'Algunos usuarios autorizados no existen',
    );
  });

  it('no avisa cuando están todos', async () => {
    const repo = crear([], [{ id: 'u1' }]);
    const aviso = jest
      .spyOn(repo['logger'], 'warn')
      .mockImplementation(() => undefined);

    await repo.buscarUsuariosPorIds(['u1']);

    expect(aviso).not.toHaveBeenCalled();
  });

  it.each([[[]], [null], [undefined]])(
    'con %p devuelve [] sin consultar',
    async (ids) => {
      const repo = crear([], []);

      await expect(
        repo.buscarUsuariosPorIds(ids as unknown as string[]),
      ).resolves.toEqual([]);
    },
  );
});
