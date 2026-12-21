import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, IsNull, Repository } from 'typeorm';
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

  /**
   * Tres recuentos encadenados pasan a dos en paralelo.
   *
   * Eran tres `await` seguidos, o sea **tres viajes de ida y vuelta a MySQL en
   * serie** para tres números. Dos cosas estaban de más:
   *
   *  - `inactivos` es `total - activos` por definición, así que su consulta no
   *    aportaba ningún dato nuevo. Se calcula y ya.
   *  - Los dos que quedan no dependen uno del otro, así que no hay razón para
   *    encadenarlos: con `Promise.all` el coste en latencia pasa de tres viajes
   *    a uno.
   *
   * **Lo que esto no arregla.** Cada `count` sigue siendo un recorrido completo
   * de `paquetes`, porque no hay índice sobre `eliminado_en` ni sobre `activo`
   * (el esquema no declara **ningún** índice). Pasar de tres recorridos a dos
   * mejora, pero el coste sigue creciendo con la tabla: eso solo lo arregla un
   * índice, y los índices necesitan una migración.
   *
   * Tampoco se ha sustituido por una sola consulta agregada
   * (`COUNT(*)` y `SUM(activo)` juntos), que sería un único viaje: exige SQL
   * crudo en el `select`, donde TypeORM no traduce nombres de propiedad a
   * columnas, y sin una base de datos contra la que ejecutarlo no se puede
   * comprobar que el SQL salga bien. No se deja escrito a ciegas algo que no se
   * puede verificar.
   */
  async getPaquetesStats() {
    const [total, activos] = await Promise.all([
      this.paqueteRepository.count({
        where: { eliminadoEn: IsNull() },
      }),
      this.paqueteRepository.count({
        where: { eliminadoEn: IsNull(), activo: true },
      }),
    ]);

    return {
      total,
      paquetes: total,
      activos,
      inactivos: total - activos,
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
    // El filtro por hotel personalizado va en la consulta, no en el bucle.
    //
    // Antes se pedían **todos** los paquetes no eliminados, cada uno con su
    // hotel y con las imágenes de ese hotel, y el `isCustom` se comprobaba
    // después en JavaScript. Como los hoteles personalizados son una minoría,
    // MySQL mandaba el catálogo entero —con `contenido`, que es `mediumtext`,
    // por cada imagen— para que el bucle tirase casi todo.
    //
    // Se filtra por la propiedad (`hotel: { isCustom: true }`) y no con SQL a
    // mano a propósito: hoy la columna se llama literalmente `isCustom`, y el
    // parche de la Fase 1 la renombra a `is_custom`. Escribiendo el nombre de
    // columna, esto se rompería el día de esa migración; con la ruta de
    // propiedad, TypeORM lo traduce en ambos casos.
    //
    // El `where` sobre la relación también la vuelve obligatoria, así que los
    // paquetes sin hotel dejan de viajar. La comprobación de `isCustom` se
    // conserva en el bucle: es barata y, si alguien toca este `where`, el
    // resultado sigue siendo correcto en vez de colarse hoteles normales.
    const paquetes = await this.paqueteRepository.find({
      relations: ['hotel', 'hotel.imagenes'],
      where: {
        eliminadoEn: IsNull(),
        hotel: { isCustom: true },
      } as FindOptionsWhere<Paquete>,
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
            hotel: p.hotel,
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
