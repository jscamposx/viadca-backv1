import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Paquete } from '../entidades/paquete.entity';
import { Hotel } from '../../entities/hotel.entity';
import { Itinerario } from '../../entities/itinerario.entity';
import { Destino } from '../../entities/destino.entity';
import { Mayoristas } from '../../entities/mayoristas.entity';
import { PaquetePartesPort } from '../domain/paquete-partes.port';
import { ReferenciasExternasPort } from '../domain/referencias-externas.port';
import { ImagenesPaqueteService } from './imagenes-paquete.service';
import { generarCodigo } from '../../utils/generar-url.util';
import { UpdateHotelDto } from '../dto/update-hotel.dto';

/**
 * Montaje de las partes de un paquete.
 *
 * Son los ayudantes que `create` y `update` comparten: traducir el itinerario,
 * preparar el hotel, resolver destinos y mayoristas, y buscar un `codigoUrl`
 * libre. Estaban como métodos privados del servicio grande, y al separar los
 * casos de uso había que elegir entre duplicarlos o darles un sitio propio.
 *
 * Los métodos son públicos porque ahora los llaman dos servicios distintos; su
 * alcance real sigue siendo el módulo.
 */
@Injectable()
export class EnsamblajePaqueteService {
  constructor(
    @InjectRepository(Paquete)
    private readonly paqueteRepository: Repository<Paquete>,
    private readonly partes: PaquetePartesPort,
    private readonly referencias: ReferenciasExternasPort,
    private readonly imagenes: ImagenesPaqueteService,
  ) {}

  /**
   * Un `codigoUrl` que no esté en uso.
   *
   * Antes esto era un bucle que generaba un código y lo consultaba, hasta diez
   * veces, en serie: el mismo patrón que tenía la clave de mayoristas. Ahora se
   * generan los diez candidatos de golpe y se consulta una vez.
   *
   * El código son 5 caracteres de un alfabeto de 62, así que hay unos 916
   * millones de combinaciones: que los diez candidatos estén todos ocupados es
   * prácticamente imposible, y por eso el caso se trata como error del servidor
   * igual que antes, con el mismo mensaje.
   */
  async generarCodigoUrlLibre(): Promise<string> {
    const candidatos = Array.from({ length: 10 }, () => generarCodigo(5));

    const ocupados = new Set(
      (
        await this.paqueteRepository.find({
          withDeleted: true,
          where: { codigoUrl: In(candidatos) },
          select: { codigoUrl: true },
        })
      ).map((p) => p.codigoUrl),
    );

    const libre = candidatos.find((codigo) => !ocupados.has(codigo));

    if (!libre) {
      throw new InternalServerErrorException(
        'No se pudo generar un código único para el paquete',
      );
    }

    return libre;
  }

  findMayoristasByIds(ids: string[]): Promise<Mayoristas[]> {
    // La comprobación de que existen todos se fue con la consulta, a
    // `infrastructure/typeorm-referencias-externas`: es parte de resolver la
    // referencia, no del caso de uso.
    return this.referencias.buscarMayoristasPorIds(ids);
  }

  parseItinerario(itinerario_texto: string): Itinerario[] {
    if (!itinerario_texto) return [];

    let textoNormalizado = itinerario_texto
      .trim()

      .replace(/[-•*]\s*dia\s+(\d+)/gi, 'DÍA $1')

      .replace(/\bdia\s+(\d+)\s*:?/gi, 'DÍA $1:')

      .replace(/\bday\s+(\d+)\s*:?/gi, 'DÍA $1:')

      .replace(/\bdia\s+(\d+)/gi, 'DÍA $1')

      .replace(/DÍA\s*(\d+)\s*[:.]?\s*/gi, 'DÍA $1: ');

    const tieneDias = /DÍA\s+\d+/i.test(textoNormalizado);

    if (!tieneDias) {
      const itinerario = new Itinerario();
      itinerario.dia_numero = 1;
      itinerario.descripcion = itinerario_texto.trim();
      return [itinerario];
    }

    return textoNormalizado
      .trim()
      .split(/(?=DÍA\s+\d+)/g)
      .map((textoDia) => {
        const match = textoDia.trim().match(/^DÍA\s+(\d+):?\s*([\s\S]*)/i);
        if (!match) return null;
        const itinerario = new Itinerario();
        itinerario.dia_numero = parseInt(match[1], 10);
        itinerario.descripcion = match[2].trim();
        return itinerario;
      })
      .filter((it): it is Itinerario => it !== null && it.descripcion !== '');
  }

  async prepareHotelForSave(
    hotelExistente: Hotel | null,
    hotelData: UpdateHotelDto,
  ): Promise<Hotel> {
    const { imagenes: imagenesDto, ...hotelDetails } = hotelData;
    const hotel = hotelExistente || this.partes.nuevoHotel();
    Object.assign(hotel, hotelDetails);

    if (imagenesDto) {
      hotel.imagenes = await this.imagenes.prepararParaGuardar(
        hotel.imagenes,
        imagenesDto,
        'hoteles',
      );
    }
    return hotel;
  }

  async processDestinosAsync(destinosDto: any[]): Promise<Destino[]> {
    if (!destinosDto || destinosDto.length === 0) {
      return [];
    }

    const batchSize = 10;
    const destinos: Destino[] = [];

    for (let i = 0; i < destinosDto.length; i += batchSize) {
      const batch = destinosDto.slice(i, i + batchSize);

      const batchPromises = batch.map(async (dto) => {
        return new Promise<Destino>((resolve) => {
          setImmediate(() => {
            const destino = Object.assign(new Destino(), dto);
            resolve(destino);
          });
        });
      });

      const batchResults = await Promise.all(batchPromises);
      destinos.push(...batchResults);

      if (i + batchSize < destinosDto.length) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    }

    return destinos;
  }
}
