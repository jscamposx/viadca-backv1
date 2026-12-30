import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { GoogleLugar } from '../entidades/google-lugar.entity';
import { GoogleResena } from '../entidades/google-resena.entity';
import {
  PaginaResenas,
  Resena,
  ResenasRepositoryPort,
  ResultadoUpsert,
  ResumenLugar,
} from '../domain/resena';

/** Traduce entre las filas y el dominio: los casos de uso no ven las entidades. */
@Injectable()
export class TypeormResenasRepository extends ResenasRepositoryPort {
  constructor(
    @InjectRepository(GoogleResena)
    private readonly resenas: Repository<GoogleResena>,
    @InjectRepository(GoogleLugar)
    private readonly lugares: Repository<GoogleLugar>,
  ) {
    super();
  }

  /**
   * Un solo `INSERT … ON DUPLICATE KEY UPDATE`: quien decide si una reseña ya
   * estaba es el `UNIQUE`, no una lectura previa. Con leer y luego guardar, dos
   * instancias a la vez insertaban la misma y una fallaba siempre.
   *
   * El `upsert` de TypeORM solo sobrescribe las columnas que recibe. Por eso
   * `aFila` no menciona `eliminadoEn`: así una reseña ocultada a mano no
   * reaparece porque Google la vuelva a mandar.
   */
  async upsertResenas(resenas: Resena[]): Promise<ResultadoUpsert> {
    if (resenas.length === 0) {
      return { nuevas: 0, actualizadas: 0 };
    }

    // Solo para informar. MySQL no lo dice: las filas afectadas mezclan altas y
    // cambios.
    const actualizadas = await this.resenas.count({
      where: { resenaId: In(resenas.map((resena) => resena.resenaId)) },
      withDeleted: true,
    });

    await this.resenas.upsert(resenas.map(aFila), ['resenaId']);

    return { nuevas: resenas.length - actualizadas, actualizadas };
  }

  async listarResenas(
    placeId: string,
    saltar: number,
    limite: number,
  ): Promise<PaginaResenas> {
    const [filas, total] = await this.resenas.findAndCount({
      where: { placeId },
      // `resenaId` desempata: sin un orden total, dos reseñas con la misma fecha
      // pueden repetirse en una página y faltar en la siguiente.
      order: { publicadoEn: 'DESC', resenaId: 'ASC' },
      skip: saltar,
      take: limite,
    });

    return { resenas: filas.map(aDominio), total };
  }

  async obtenerResumen(placeId: string): Promise<ResumenLugar | null> {
    const fila = await this.lugares.findOne({ where: { placeId } });

    return (
      fila && {
        placeId: fila.placeId,
        nombre: fila.nombre,
        calificacionMedia: fila.rating === null ? null : Number(fila.rating),
        totalResenas: fila.userRatingsTotal,
        urlPerfil: fila.urlPerfil,
        sincronizadoEn: fila.sincronizadoEn,
      }
    );
  }

  async guardarResumen(resumen: ResumenLugar): Promise<void> {
    await this.lugares.upsert(
      {
        placeId: resumen.placeId,
        nombre: resumen.nombre,
        rating: resumen.calificacionMedia?.toFixed(1) ?? null,
        userRatingsTotal: resumen.totalResenas,
        urlPerfil: resumen.urlPerfil,
        sincronizadoEn: resumen.sincronizadoEn,
        // Al revés que las reseñas, el resumen no se modera. Si quedara borrado,
        // la fecha no se vería y se llamaría a Google todos los días.
        eliminadoEn: null,
      },
      ['placeId'],
    );
  }
}

function aFila(resena: Resena): Partial<GoogleResena> {
  return {
    resenaId: resena.resenaId,
    placeId: resena.placeId,
    autorNombre: resena.autorNombre,
    autorFotoUrl: resena.autorFotoUrl,
    autorUrl: resena.autorUrl,
    calificacion: resena.calificacion.toFixed(1),
    texto: resena.texto,
    idioma: resena.idioma,
    textoOriginal: resena.textoOriginal,
    idiomaOriginal: resena.idiomaOriginal,
    traducida: resena.traducida,
    publicadoEn: resena.publicadoEn,
    mesVisita: resena.mesVisita,
    urlResena: resena.url,
    urlDenuncia: resena.urlDenuncia,
  };
}

function aDominio(fila: GoogleResena): Resena {
  return {
    resenaId: fila.resenaId,
    placeId: fila.placeId,
    autorNombre: fila.autorNombre,
    autorFotoUrl: fila.autorFotoUrl,
    autorUrl: fila.autorUrl,
    calificacion: Number(fila.calificacion),
    texto: fila.texto,
    idioma: fila.idioma,
    textoOriginal: fila.textoOriginal,
    idiomaOriginal: fila.idiomaOriginal,
    traducida: fila.traducida,
    publicadoEn: fila.publicadoEn,
    mesVisita: fila.mesVisita,
    url: fila.urlResena,
    urlDenuncia: fila.urlDenuncia,
  };
}
