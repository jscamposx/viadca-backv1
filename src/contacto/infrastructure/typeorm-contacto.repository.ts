import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DeepPartial, Repository } from 'typeorm';
import { Contacto } from '../../entities/contacto.entity';
import {
  ContactoRepositoryPort,
  DatosContacto,
} from '../domain/datos-contacto';

/**
 * Implementación con TypeORM.
 *
 * **Este es el único archivo del módulo que conoce los nombres de las
 * columnas.** `num_telefono` y `correo_electronico` no aparecen en ninguna otra
 * parte, y por eso el renombrado de tabla que trae la Fase 1
 * (`contacto` → `configuracion_contacto`) se resolverá cambiando aquí y en la
 * entidad, sin tocar casos de uso ni controlador.
 */
@Injectable()
export class TypeormContactoRepository extends ContactoRepositoryPort {
  constructor(
    @InjectRepository(Contacto)
    private readonly repo: Repository<Contacto>,
  ) {
    super();
  }

  async obtener(): Promise<DatosContacto | null> {
    const fila = await this.repo.findOne({ where: {} });
    return fila ? this.aDatos(fila) : null;
  }

  async guardar(datos: DatosContacto): Promise<DatosContacto> {
    const fila = (await this.repo.findOne({ where: {} })) ?? this.crearFila();
    const guardada = await this.repo.save(
      this.repo.merge(fila, this.aColumnas(datos)),
    );

    return this.aDatos(guardada);
  }

  /**
   * La tabla es de una sola fila. Si no existe se crea vacía, igual que hacía
   * `getOrCreateSingleton`, para que un `PATCH` sobre una instalación nueva no
   * falle.
   */
  private crearFila(): Contacto {
    const vacia: DeepPartial<Contacto> = {
      num_telefono: null,
      num_whatsapp: null,
      correo_electronico: null,
      direccion: null,
      horario: null,
      facebook: null,
      instagram: null,
      tiktok: null,
      youtube: null,
    };

    return this.repo.create(vacia);
  }

  private aDatos(fila: Contacto): DatosContacto {
    return {
      telefono: fila.num_telefono ?? null,
      email: fila.correo_electronico ?? null,
      whatsapp: fila.num_whatsapp ?? null,
      direccion: fila.direccion ?? null,
      horario: fila.horario ?? null,
      facebook: fila.facebook ?? null,
      instagram: fila.instagram ?? null,
      tiktok: fila.tiktok ?? null,
      youtube: fila.youtube ?? null,
    };
  }

  private aColumnas(datos: DatosContacto): Partial<Contacto> {
    return {
      num_telefono: datos.telefono,
      correo_electronico: datos.email,
      num_whatsapp: datos.whatsapp,
      direccion: datos.direccion,
      horario: datos.horario,
      facebook: datos.facebook,
      instagram: datos.instagram,
      tiktok: datos.tiktok,
      youtube: datos.youtube,
    };
  }
}
