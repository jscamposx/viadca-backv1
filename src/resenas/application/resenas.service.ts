import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CachePort } from '@shared/ports/cache.port';
import { ResenasConfig } from '../../core/config';
import { Resena, ResenasRepositoryPort } from '../domain/resena';
import {
  ResenaPublicaDto,
  ResenasPaginadasDto,
  ResumenResenasDto,
} from '../presentation/dto/resenas-respuesta.dto';

/** Una hora: los datos cambian una vez al mes. */
const TTL_MS = 60 * 60 * 1000;

/**
 * Cualquiera puede pedir todas las combinaciones de `page` y `limit`, y las
 * páginas caducadas no se borran solas: sin tope, 600 reseñas ocupaban 131 MB.
 */
const MAXIMO_DE_PAGINAS_EN_CACHE = 50;

const RESUMEN_VACIO: ResumenResenasDto = {
  placeId: null,
  nombre: null,
  calificacionMedia: null,
  totalResenas: 0,
  urlPerfil: null,
  sincronizadoEn: null,
};

/**
 * Listado público de reseñas.
 *
 * La caché está aquí y no en un `CacheInterceptor` por dos motivos. El
 * interceptor usa la URL como clave, así que en una ruta pública cada `?_t=…`
 * inventado guarda otra copia de la misma página, y `cache-manager` no pone tope
 * ni limpia las caducadas. Y desde aquí se puede invalidar al sincronizar.
 */
@Injectable()
export class ResenasService {
  private readonly placeId: string | undefined;

  /** Forma parte de las claves: al cambiar, las páginas guardadas dejan de valer. */
  private generacion = 0;

  /**
   * Las claves en caché, de la más antigua a la más nueva. En un `Set`, para que
   * una página que caduca y se vuelve a leer no cuente dos veces.
   */
  private readonly guardadas = new Set<string>();

  constructor(
    private readonly repositorio: ResenasRepositoryPort,
    private readonly cache: CachePort,
    configService: ConfigService,
  ) {
    this.placeId = configService.get<ResenasConfig>('resenas')!.placeId;
  }

  async listar(page: number, limit: number): Promise<ResenasPaginadasDto> {
    if (!this.placeId) {
      return { data: [], ...pie(page, limit, 0), resumen: RESUMEN_VACIO };
    }

    const clave = `resenas:${this.generacion}:${page}:${limit}`;
    const enCache = await this.cache.obtener<ResenasPaginadasDto>(clave);

    if (enCache) {
      return enCache;
    }

    const [{ resenas, total }, resumen] = await Promise.all([
      this.repositorio.listarResenas(this.placeId, (page - 1) * limit, limit),
      this.repositorio.obtenerResumen(this.placeId),
    ]);

    const respuesta: ResenasPaginadasDto = {
      data: resenas.map(aDto),
      ...pie(page, limit, total),
      resumen: resumen ?? RESUMEN_VACIO,
    };

    await this.cache.guardar(clave, respuesta, TTL_MS);
    this.guardadas.add(clave);

    if (this.guardadas.size > MAXIMO_DE_PAGINAS_EN_CACHE) {
      const [masAntigua] = this.guardadas;
      this.guardadas.delete(masAntigua);
      await this.cache.eliminar(masAntigua);
    }

    return respuesta;
  }

  /** Lo llama la sincronización cuando hay datos nuevos. */
  invalidar(): void {
    this.generacion += 1;
  }
}

/** Una lista vacía tiene una página, no cero: evita el «página 1 de 0». */
function pie(
  page: number,
  limit: number,
  total: number,
): Pick<ResenasPaginadasDto, 'pagination'> {
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return {
    pagination: {
      currentPage: page,
      totalPages,
      totalItems: total,
      itemsPerPage: limit,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
  };
}

function aDto(resena: Resena): ResenaPublicaDto {
  return {
    id: resena.resenaId,
    autor: resena.autorNombre,
    autorFotoUrl: resena.autorFotoUrl,
    autorPerfilUrl: resena.autorUrl,
    calificacion: resena.calificacion,
    texto: resena.texto,
    idioma: resena.idioma,
    textoOriginal: resena.textoOriginal,
    idiomaOriginal: resena.idiomaOriginal,
    traducida: resena.traducida,
    publicadoEn: resena.publicadoEn,
    mesVisita: resena.mesVisita,
    url: resena.url,
    urlDenuncia: resena.urlDenuncia,
  };
}
