import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Mayoristas } from '../../entities/mayoristas.entity';
import { Usuario } from '../../entities/usuario.entity';
import { ReferenciasExternasPort } from '../domain/referencias-externas.port';

/**
 * Resuelve las referencias a otros módulos.
 *
 * Sigue leyendo de las tablas de `mayoristas` y `usuarios` con TypeORM, igual
 * que antes: lo que cambia es que el acoplamiento queda confinado a este
 * archivo en lugar de estar repartido por los casos de uso. Cuando esos módulos
 * expongan un puerto propio, se cambia aquí y en ningún sitio más.
 */
@Injectable()
export class TypeormReferenciasExternasRepository extends ReferenciasExternasPort {
  private readonly logger = new Logger(
    TypeormReferenciasExternasRepository.name,
  );

  constructor(
    @InjectRepository(Mayoristas)
    private readonly mayoristas: Repository<Mayoristas>,
    @InjectRepository(Usuario)
    private readonly usuarios: Repository<Usuario>,
  ) {
    super();
  }

  /**
   * Lanza `NotFoundException` si falta alguno, con el mensaje literal que tenía
   * `findMayoristasByIds`.
   */
  async buscarMayoristasPorIds(ids: string[]): Promise<Mayoristas[]> {
    if (!ids || ids.length === 0) {
      return [];
    }

    const encontrados = await this.mayoristas.findBy({ id: In(ids) });

    if (encontrados.length !== ids.length) {
      throw new NotFoundException(
        'Uno o más mayoristas no fueron encontrados.',
      );
    }

    return encontrados;
  }

  /**
   * Devuelve los que existan, sin lanzar.
   *
   * La asimetría con los mayoristas es la que ya había, y es razonable: que un
   * usuario autorizado se haya dado de baja no debe impedir guardar el paquete,
   * mientras que un paquete sin su mayorista no se puede vender. Se deja el
   * aviso en el log, también como estaba.
   */
  async buscarUsuariosPorIds(ids: string[]): Promise<Usuario[]> {
    if (!ids || ids.length === 0) {
      return [];
    }

    const encontrados = await this.usuarios.find({ where: { id: In(ids) } });

    if (encontrados.length !== ids.length) {
      this.logger.warn('Algunos usuarios autorizados no existen');
    }

    return encontrados;
  }
}
