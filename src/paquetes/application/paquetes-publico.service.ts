import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Paquete } from '../entidades/paquete.entity';
import { Imagen } from '../../entities/imagen.entity';
import { PaquetePublicListDto } from '../dto/paquete-public-list.dto';
import { puedeAcceder } from '../domain/acceso-paquete';
import { normalizarTipoAcceso } from '../domain/tipo-acceso';

/**
 * Catálogo público de paquetes.
 *
 * Primer corte de `PaquetesService`, y la costura no la elegí yo: la marcaban
 * ya los controladores. Estos cinco métodos son exactamente lo que consume
 * `PaquetesPublicController`, frente a los doce de administración.
 *
 * El grupo resultó autocontenido: solo necesita el repositorio de paquetes.
 * Ninguno de los cinco llamaba a un método de escritura, lo que confirma que la
 * separación entre leer el catálogo y modificarlo ya existía de hecho, solo que
 * dentro del mismo archivo de 1.400 líneas.
 */
@Injectable()
export class PaquetesPublicoService {
  private readonly logger = new Logger(PaquetesPublicoService.name);

  constructor(
    @InjectRepository(Paquete)
    private readonly paqueteRepository: Repository<Paquete>,
  ) {}

  async findOneByCodigoUrl(codigoUrl: string): Promise<Paquete> {
    const paquete = await this.paqueteRepository.findOne({
      where: { codigoUrl },
      relations: [
        'destinos',
        'itinerarios',
        'hotel',
        'imagenes',
        'mayoristas',
        'hotel.imagenes',
      ],
    });
    if (!paquete) {
      throw new NotFoundException(
        `Paquete con codigoUrl "${codigoUrl}" no encontrado`,
      );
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

  async findOnePublicByCodigoUrl(codigoUrl: string): Promise<any> {
    const paquete = await this.findOneByCodigoUrl(codigoUrl);

    if (!paquete.activo) {
      return { activo: false };
    }

    const formatDate = (d: Date | string | null | undefined) =>
      d ? new Date(d).toISOString().split('T')[0] : null;

    const toDecimalString = (v: any) =>
      v === null || v === undefined || v === '' ? null : Number(v).toFixed(2);

    const mapImagen = (img: Imagen) => ({
      orden: img.orden,
      tipo: img.tipo,
      contenido: img.contenido,
      cloudinary_public_id: img.cloudinary_public_id ?? null,
      cloudinary_url: img.cloudinary_url ?? null,
      mime_type: (img as any).mime_type ?? null,
      nombre: (img as any).nombre ?? null,
    });

    return {
      id: paquete.id,
      codigoUrl: paquete.codigoUrl,
      titulo: paquete.titulo,
      origen: paquete.origen,
      origen_lat: paquete.origen_lat,
      origen_lng: paquete.origen_lng,
      fecha_inicio: formatDate(paquete.fecha_inicio),
      fecha_fin: formatDate(paquete.fecha_fin),
      duracion_dias: paquete.duracion_dias,
      personas: paquete.personas ?? null,
      incluye: paquete.incluye,
      no_incluye: paquete.no_incluye,
      requisitos: paquete.requisitos,
      descuento: toDecimalString(paquete.descuento),
      anticipo: toDecimalString(paquete.anticipo),
      precio_vuelo: toDecimalString(paquete.precio_vuelo),
      precio_hospedaje: toDecimalString(paquete.precio_hospedaje),
      precio_total: toDecimalString(paquete.precio_total),
      moneda: paquete.moneda, // agregado
      notas: paquete.notas,
      activo: paquete.activo,
      favorito: paquete.favorito,
      destinos: (paquete.destinos || []).map((d) => ({
        ciudad: (d as any).ciudad,
        estado: (d as any).estado,
        pais: (d as any).pais,
        destino_lng: d.destino_lng,
        destino_lat: d.destino_lat,
        orden: d.orden,
      })),
      itinerarios: (paquete.itinerarios || [])
        .sort((a, b) => a.dia_numero - b.dia_numero)
        .map((itinerario) => ({
          dia_numero: itinerario.dia_numero,
          descripcion: itinerario.descripcion,
        })),
      imagenes: (paquete.imagenes || []).map(mapImagen),
      hotel: paquete.hotel
        ? {
            id: paquete.hotel.id,
            placeId: paquete.hotel.placeId,
            nombre: paquete.hotel.nombre,
            estrellas: paquete.hotel.estrellas,
            isCustom: paquete.hotel.isCustom,
            total_calificaciones: paquete.hotel.total_calificaciones,
            imagenes: (paquete.hotel.imagenes || [])
              .sort((a, b) => a.orden - b.orden)
              .map(mapImagen),
          }
        : null,
    };
  }

  /**
   * Obtiene SOLO paquetes públicos (sin autenticación)
   * Los paquetes privados requieren login
   */
  async findAllPublicSimple(): Promise<PaquetePublicListDto[]> {
    const paquetes = await this.paqueteRepository.find({
      relations: ['imagenes', 'destinos', 'mayoristas'],
      where: {
        eliminadoEn: null,
        activo: true,
        esPublico: true, // Solo paquetes públicos
        tipoAcceso: 'publico', // Solo paquetes de tipo público (excluye link-privado)
      } as any,
      order: {
        creadoEn: 'DESC',
      },
    });

    return paquetes.map((paquete) => {
      const imagenesOrdenadas = [...(paquete.imagenes || [])].sort(
        (a, b) => a.orden - b.orden,
      );
      const primeraImagen = imagenesOrdenadas[0] || null;

      const destinosOrdenados = [...(paquete.destinos || [])].sort(
        (a, b) => a.orden - b.orden,
      );
      const destinos = destinosOrdenados.map((d) => ({
        ciudad: (d as any).ciudad,
        estado: (d as any).estado,
        pais: (d as any).pais,
      }));

      const mayoristasTipos = Array.from(
        new Set((paquete.mayoristas || []).map((m) => m.tipo_producto)),
      );

      return {
        codigoUrl: paquete.codigoUrl,
        titulo: paquete.titulo,
        destinos,
        precio_total: Number(paquete.precio_total),
        moneda: paquete.moneda,
        duracion_dias: paquete.duracion_dias,
        primera_imagen: primeraImagen ? primeraImagen.contenido : null,
        activo: paquete.activo,
        descuento:
          paquete.descuento > 0 ? Number(paquete.descuento) : undefined,
        mayoristas_tipos: mayoristasTipos,
        favorito: paquete.favorito,
        personas: paquete.personas ?? null,
        esPublico: paquete.esPublico, // Para que el front sepa
        tipoAcceso: normalizarTipoAcceso(paquete.tipoAcceso),
      } as PaquetePublicListDto;
    });
  }

  /**
   * Obtiene paquetes accesibles para un usuario autenticado:
   * - Paquetes públicos (esPublico = true)
   * - Paquetes privados donde el usuario está autorizado
   * - Todos los paquetes si el usuario es admin
   */
  async findAllForUser(
    userId: string,
    userRole: string,
  ): Promise<PaquetePublicListDto[]> {
    let paquetes: Paquete[];

    if (userRole === 'admin') {
      // Admin ve TODOS los paquetes privados (para gestión), pero NO los link-privado
      paquetes = await this.paqueteRepository.find({
        relations: [
          'imagenes',
          'destinos',
          'mayoristas',
          'usuariosAutorizados',
        ],
        where: {
          eliminadoEn: null,
          activo: true,
          esPublico: false, // Solo privados
          tipoAcceso: 'privado', // Excluye link-privado
        } as any,
        order: {
          creadoEn: 'DESC',
        },
      });
      this.logger.debug(`Admin: ${paquetes.length} paquetes privados`);
    } else {
      // Usuario normal: SOLO privados donde está autorizado (excluye link-privado)
      const allPaquetes = await this.paqueteRepository.find({
        relations: [
          'imagenes',
          'destinos',
          'mayoristas',
          'usuariosAutorizados',
        ],
        where: {
          eliminadoEn: null,
          activo: true,
          esPublico: false, // Solo privados
          tipoAcceso: 'privado', // Excluye link-privado
        } as any,
        order: {
          creadoEn: 'DESC',
        },
      });

      paquetes = allPaquetes.filter((p) => {
        return p.usuariosAutorizados?.some((u) => u.id === userId) || false;
      });

      this.logger.debug(
        `${paquetes.length} de ${allPaquetes.length} paquetes privados autorizados`,
      );
    }

    return paquetes.map((paquete) => {
      const imagenesOrdenadas = [...(paquete.imagenes || [])].sort(
        (a, b) => a.orden - b.orden,
      );
      const primeraImagen = imagenesOrdenadas[0] || null;

      const destinosOrdenados = [...(paquete.destinos || [])].sort(
        (a, b) => a.orden - b.orden,
      );
      const destinos = destinosOrdenados.map((d) => ({
        ciudad: (d as any).ciudad,
        estado: (d as any).estado,
        pais: (d as any).pais,
      }));

      const mayoristasTipos = Array.from(
        new Set((paquete.mayoristas || []).map((m) => m.tipo_producto)),
      );

      return {
        codigoUrl: paquete.codigoUrl,
        titulo: paquete.titulo,
        destinos,
        precio_total: Number(paquete.precio_total),
        moneda: paquete.moneda,
        duracion_dias: paquete.duracion_dias,
        primera_imagen: primeraImagen ? primeraImagen.contenido : null,
        activo: paquete.activo,
        descuento:
          paquete.descuento > 0 ? Number(paquete.descuento) : undefined,
        mayoristas_tipos: mayoristasTipos,
        favorito: paquete.favorito,
        personas: paquete.personas ?? null,
        esPublico: paquete.esPublico, // ✅ Campo agregado
        tipoAcceso: normalizarTipoAcceso(paquete.tipoAcceso),
      } as PaquetePublicListDto;
    });
  }

  /**
   * Si un solicitante puede ver un paquete.
   *
   * La decisión está en `domain/acceso-paquete`, probada sin base de datos.
   * Aquí solo queda traer la fila, que es lo único que necesita la base.
   */
  async canUserAccessPaquete(
    codigoUrl: string,
    userId?: string,
    userRole?: string,
  ): Promise<boolean> {
    const paquete = await this.paqueteRepository.findOne({
      where: { codigoUrl, eliminadoEn: null } as any,
      relations: ['usuariosAutorizados'],
    });

    if (!paquete) {
      return false;
    }

    return puedeAcceder(paquete, { id: userId, rol: userRole });
  }
}
