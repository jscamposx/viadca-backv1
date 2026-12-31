import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, In, IsNull, Repository } from 'typeorm';
import { Paquete } from '../entidades/paquete.entity';
import { Imagen } from '../../entities/imagen.entity';
import { PaquetePublicListDto } from '../dto/paquete-public-list.dto';
import { PaquetesPublicoQueryDto } from '../dto/paquetes-publico-query.dto';
import { PaginatedResponse } from '../dto/pagination.dto';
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
   * Catálogo público, paginado (sin autenticación).
   *
   * **Antes devolvía el catálogo entero.** No aceptaba parámetros, así que una
   * petición sin autenticar traía todos los paquetes activos y públicos con sus
   * tres colecciones. Medido con 20.000 paquetes sembrados: **2.771 ms y 7.791
   * registros** por petición.
   *
   * El coste no era encontrar las filas —la consulta base tarda 29 ms— sino
   * traerlas: unir `imagenes` y `destinos` a la vez multiplica, porque son dos
   * colecciones. 7.791 × 8 imágenes × 3 destinos = **186.984 filas** para
   * devolver 7.791 registros.
   *
   * Antes de llegar aquí se probaron las tres salidas que no cambian el
   * contrato, y **las tres fallaron**: seleccionar solo las columnas del DTO
   * bajó un 23% (el coste son las filas, no las columnas); traer solo la primera
   * imagen con `ROW_NUMBER() OVER (PARTITION BY …)` tardó lo mismo pese a
   * devolver 24 veces menos filas; y `relationLoadStrategy: 'query'` de TypeORM
   * pasó de 300 segundos. Por eso el arreglo es paginar, que **sí** cambia el
   * contrato: ninguna reescritura de la consulta lo arregla.
   *
   * La paginación va en dos consultas, igual que el listado de administración y
   * por el mismo motivo: con `skip`/`take` sobre un `leftJoin` de colecciones,
   * TypeORM materializa la unión entera para quedarse con unos pocos ids. Aquí
   * pesaría aún más, porque son dos colecciones en lugar de una.
   */
  async findAllPublicSimple(
    query: PaquetesPublicoQueryDto = {},
  ): Promise<PaginatedResponse<PaquetePublicListDto>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 12;
    const skip = (page - 1) * limit;

    const filtro: FindOptionsWhere<Paquete> = {
      eliminadoEn: IsNull(),
      activo: true,
      esPublico: true, // Solo paquetes públicos
      tipoAcceso: 'publico', // Solo de tipo público (excluye link-privado)
    };

    // Los ids de la página, sin unir ninguna colección.
    //
    // El desempate por `id` no es cosmético: sin él, dos paquetes creados en el
    // mismo instante —una importación, una migración— pueden repartirse distinto
    // entre páginas en cada petición, y entonces uno sale dos veces y otro no
    // sale. `creadoEn` tiene precisión de segundo, así que el empate no es
    // hipotético.
    const [idsDePagina, total] = await Promise.all([
      this.paqueteRepository.find({
        select: { id: true },
        where: filtro,
        order: { creadoEn: 'DESC', id: 'ASC' },
        skip,
        take: limit,
      }),
      this.paqueteRepository.count({ where: filtro }),
    ]);

    const totalPages = Math.ceil(total / limit) || 1;
    const paginacion = {
      currentPage: page,
      totalPages,
      totalItems: total,
      itemsPerPage: limit,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    };

    if (idsDePagina.length === 0) {
      return { data: [], pagination: paginacion };
    }

    const paquetes = await this.paqueteRepository.find({
      relations: ['imagenes', 'destinos', 'mayoristas'],
      where: { id: In(idsDePagina.map((p) => p.id)) },
      // `IN` no conserva ningún orden, así que se repite el de arriba. Sin esto
      // la página saldría barajada aunque sus filas fueran las correctas.
      order: { creadoEn: 'DESC', id: 'ASC' },
    });

    const data = paquetes.map((paquete) => {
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

    return { data, pagination: paginacion };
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
