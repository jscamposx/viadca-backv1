import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Destino } from '../../entities/destino.entity';
import { Hotel } from '../../entities/hotel.entity';
import { Imagen } from '../../entities/imagen.entity';
import { Itinerario } from '../../entities/itinerario.entity';
import { PaquetePartesPort } from '../domain/paquete-partes.port';

/**
 * Implementación con TypeORM de la persistencia de las partes del agregado.
 *
 * Los cuatro repositorios que antes estaban en `PaquetesService` viven aquí, que
 * es donde deben: este es el único archivo del módulo que sabe que detrás hay
 * un ORM.
 */
@Injectable()
export class TypeormPaquetePartesRepository extends PaquetePartesPort {
  constructor(
    @InjectRepository(Hotel)
    private readonly hoteles: Repository<Hotel>,
    @InjectRepository(Imagen)
    private readonly imagenes: Repository<Imagen>,
    @InjectRepository(Itinerario)
    private readonly itinerarios: Repository<Itinerario>,
    @InjectRepository(Destino)
    private readonly destinos: Repository<Destino>,
  ) {
    super();
  }

  nuevoHotel(datos: Partial<Hotel> = {}): Hotel {
    return this.hoteles.create(datos);
  }

  async eliminarHotel(hotel: Hotel): Promise<void> {
    await this.hoteles.remove(hotel);
  }

  nuevaImagen(datos: Partial<Imagen> = {}): Imagen {
    return this.imagenes.create(datos);
  }

  guardarImagen(imagen: Imagen): Promise<Imagen> {
    return this.imagenes.save(imagen);
  }

  async eliminarItinerarios(itinerarios: Itinerario[]): Promise<void> {
    await this.itinerarios.remove(itinerarios);
  }

  async eliminarDestinos(destinos: Destino[]): Promise<void> {
    await this.destinos.remove(destinos);
  }
}
