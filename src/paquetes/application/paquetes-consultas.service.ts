import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Paquete } from '../entidades/paquete.entity';
import { Hotel } from '../../entities/hotel.entity';

/**
 * Consultas de administración.
 *
 * Segundo corte: lo que `PaquetesController` lee, frente a lo que escribe. La
 * división entre mandatos y consultas no es decorativa aquí — estos métodos
 * solo necesitan el repositorio de paquetes, mientras que los de escritura
 * arrastran transacciones, el puerto de partes del agregado, el de referencias
 * externas, el de almacenamiento y las notificaciones.
 *
 * `findOne` vive aquí y no con los mandatos aunque `update` lo use: cargar el
 * agregado es una consulta, y que un mandato empiece por una es lo normal.
 */
@Injectable()
export class PaquetesConsultasService {
  private readonly logger = new Logger(PaquetesConsultasService.name);

  constructor(
    @InjectRepository(Paquete)
    private readonly paqueteRepository: Repository<Paquete>,
  ) {}

  async findOne(id: string): Promise<Paquete> {
    const paquete = await this.paqueteRepository.findOne({
      where: { id },
      relations: [
        'destinos',
        'itinerarios',
        'hotel',
        'imagenes',
        'mayoristas',
        'hotel.imagenes',
        'usuariosAutorizados',
      ],
    });
    if (!paquete) {
      throw new NotFoundException(`Paquete con ID "${id}" no encontrado`);
    }

    if (paquete.destinos) {
      paquete.destinos.sort((a, b) => a.orden - b.orden);
    }
    if (paquete.imagenes) {
      paquete.imagenes.sort((a, b) => a.orden - b.orden);
    }
    if (paquete.hotel && paquete.hotel.imagenes) {
      paquete.hotel.imagenes.sort((a, b) => a.orden - b.orden);
    }

    if (paquete.itinerarios) {
      paquete.itinerarios.sort((a, b) => a.dia_numero - b.dia_numero);
    }

    return paquete;
  }

  /**
   * Carga un paquete para la cotización en PDF.
   *
   * Las relaciones y el mensaje de error son LITERALMENTE los que tenía
   * `PdfService.generarCotizacionPDF`, comillas incluidas: el controlador
   * convierte cualquier excepción en un 500 cuyo cuerpo lleva `error.message`,
   * así que ese texto es visible para el cliente.
   *
   * (De paso queda anotado: que un paquete inexistente devuelva 500 en vez de
   * 404 es un fallo real, pero arreglarlo cambia el contrato HTTP y no entra
   * en este refactor.)
   */
  async obtenerParaCotizacion(id: string): Promise<Paquete> {
    const paquete = await this.paqueteRepository.findOne({
      where: { id },
      relations: [
        'destinos',
        'imagenes',
        'hotel',
        'hotel.imagenes',
        'itinerarios',
      ],
    });

    if (!paquete) {
      throw new NotFoundException(`Paquete con ID ${id} no encontrado`);
    }

    return paquete;
  }

  async getPaquetesStats() {
    const total = await this.paqueteRepository.count({
      where: { eliminadoEn: null } as any,
    });
    const activos = await this.paqueteRepository.count({
      where: { eliminadoEn: null, activo: true } as any,
    });
    const inactivos = await this.paqueteRepository.count({
      where: { eliminadoEn: null, activo: false } as any,
    });

    return {
      total,
      paquetes: total,
      activos,
      inactivos,
    };
  }

  /**
   * Devuelve SOLO los hoteles personalizados (isCustom=true) de paquetes no eliminados.
   * Incluye imágenes de hotel y datos mínimos del paquete (id, codigoUrl, titulo, activo).
   */
  async findAllCustomHotelsFull(): Promise<
    Array<{
      hotel: Hotel;
      paquete: Pick<Paquete, 'id' | 'codigoUrl' | 'titulo' | 'activo'>;
      primera_imagen?: string | null;
    }>
  > {
    const paquetes = await this.paqueteRepository.find({
      relations: ['hotel', 'hotel.imagenes'],
      where: { eliminadoEn: null } as any,
      order: { creadoEn: 'DESC' },
    });

    // Deduplicar por placeId del hotel (primer encuentro = paquete más reciente por el order DESC)
    const vistos = new Set<string>();
    const result: Array<{
      hotel: Hotel;
      paquete: Pick<Paquete, 'id' | 'codigoUrl' | 'titulo' | 'activo'>;
      primera_imagen?: string | null;
    }> = [];

    for (const p of paquetes) {
      if (p.hotel?.isCustom === true) {
        const key = p.hotel.placeId || p.hotel.id;
        if (key && !vistos.has(key)) {
          if (p.hotel.imagenes) {
            p.hotel.imagenes.sort((a, b) => a.orden - b.orden);
          }
          const primera =
            p.hotel.imagenes && p.hotel.imagenes.length > 0
              ? p.hotel.imagenes[0]
              : null;
          result.push({
            hotel: p.hotel as Hotel,
            paquete: {
              id: p.id,
              codigoUrl: p.codigoUrl,
              titulo: p.titulo,
              activo: p.activo,
            },
            primera_imagen: primera ? primera.contenido : null,
          });
          vistos.add(key);
        }
      }
    }

    return result;
  }
}
