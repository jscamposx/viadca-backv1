import { EventEmitter } from 'node:events';
import { ConfigService } from '@nestjs/config';
import { ResenasConfig } from '../src/core/config';
import {
  DatosLugar,
  LugarConResenas,
  PaginaResenas,
  Resena,
  ResenasGooglePort,
  ResenasRepositoryPort,
  ResultadoUpsert,
  ResumenLugar,
} from '../src/resenas/domain/resena';
import { CachePort } from '../src/shared/ports/cache.port';

/** Lo que comparten las pruebas del módulo de reseñas. */

export const PLACE = 'ChIJ_prueba';

export const idDe = (n: number) => `places/${PLACE}/reviews/r${n}`;

/** Sin dos campos iguales: así se nota si uno acaba en el sitio de otro. */
export function resena(n: number, cambios: Partial<Resena> = {}): Resena {
  return {
    resenaId: idDe(n),
    placeId: PLACE,
    autorNombre: `Autor ${n}`,
    autorFotoUrl: `https://google.test/foto/${n}`,
    autorUrl: `https://google.test/autor/${n}`,
    calificacion: 5,
    texto: `texto ${n}`,
    idioma: 'es',
    textoOriginal: `text ${n}`,
    idiomaOriginal: 'en',
    traducida: true,
    publicadoEn: new Date(Date.UTC(2026, 0, n)),
    mesVisita: '2025-12',
    url: `https://google.test/resena/${n}`,
    urlDenuncia: `https://google.test/denuncia/${n}`,
    ...cambios,
  };
}

/** Todo lo que puede faltar, sin valor. */
export const SOLO_ESTRELLAS: Resena = {
  resenaId: idDe(0),
  placeId: PLACE,
  autorNombre: null,
  autorFotoUrl: null,
  autorUrl: null,
  calificacion: 4,
  texto: null,
  idioma: null,
  textoOriginal: null,
  idiomaOriginal: null,
  traducida: false,
  publicadoEn: null,
  mesVisita: null,
  url: null,
  urlDenuncia: null,
};

export const DATOS: DatosLugar = {
  placeId: PLACE,
  nombre: 'Viadca',
  calificacionMedia: 4.6,
  totalResenas: 87,
  urlPerfil: 'https://google.test/perfil',
};

/** Como el de verdad, no sabe nada de un espacio que no sea el suyo. */
export const configResenas = (config: Partial<ResenasConfig> = {}) =>
  ({
    get: (espacio: string) =>
      espacio === 'resenas'
        ? { apiKey: 'clave', placeId: PLACE, configurado: true, ...config }
        : undefined,
  }) as unknown as ConfigService;

/** Todo lo obligatorio en producción, y nada de Google. */
export const PRODUCCION = {
  NODE_ENV: 'production',
  DB_TYPE: 'mysql',
  DB_HOST: 'localhost',
  DB_PORT: '3306',
  DB_USERNAME: 'viadca',
  DB_PASSWORD: 'secreta',
  DB_DATABASE: 'viadca',
  JWT_SECRET: 'x'.repeat(40),
  FRONTEND_URL: 'https://viadca.test',
  CLOUDINARY_CLOUD_NAME: 'viadca',
  CLOUDINARY_API_KEY: 'clave',
  CLOUDINARY_API_SECRET: 'secreto',
  SMTP_HOST: 'smtp.test',
  SMTP_USER: 'usuario',
  SMTP_PASS: 'clave',
  SMTP_FROM: 'no-responder@viadca.test',
};

/**
 * No sirve para probar que el upsert no duplica: eso lo decidiría este doble y
 * no el código de verdad. Para eso está `resenas-repositorio.spec.ts`.
 */
export class RepositorioEnMemoria extends ResenasRepositoryPort {
  resumen: ResumenLugar | null = null;
  lecturas = 0;
  private readonly filas = new Map<string, Resena>();

  constructor(resenas: Resena[] = []) {
    super();
    resenas.forEach((r) => this.filas.set(r.resenaId, r));
  }

  upsertResenas(resenas: Resena[]): Promise<ResultadoUpsert> {
    const actualizadas = resenas.filter((r) =>
      this.filas.has(r.resenaId),
    ).length;
    resenas.forEach((r) => this.filas.set(r.resenaId, r));

    return Promise.resolve({
      nuevas: resenas.length - actualizadas,
      actualizadas,
    });
  }

  listarResenas(
    _placeId: string,
    saltar: number,
    limite: number,
  ): Promise<PaginaResenas> {
    this.lecturas += 1;
    const todas = [...this.filas.values()];

    return Promise.resolve({
      resenas: todas.slice(saltar, saltar + limite),
      total: todas.length,
    });
  }

  obtenerResumen(): Promise<ResumenLugar | null> {
    return Promise.resolve(this.resumen);
  }

  guardarResumen(resumen: ResumenLugar): Promise<void> {
    this.resumen = resumen;
    return Promise.resolve();
  }
}

export class GoogleFalso extends ResenasGooglePort {
  /** Cuándo se le llamó, en milisegundos. */
  readonly llamadas: number[] = [];
  /** Para dejar una llamada a medias. */
  espera: Promise<void> = Promise.resolve();
  /** Un `Error` es un fallo de Google. */
  respuesta: LugarConResenas | Error = {
    datos: DATOS,
    resenas: [resena(1), resena(2)],
  };

  async obtenerLugar(): Promise<LugarConResenas> {
    this.llamadas.push(Date.now());
    await this.espera;

    if (this.respuesta instanceof Error) {
      throw this.respuesta;
    }

    return this.respuesta;
  }
}

export class CacheEnMemoria extends CachePort {
  readonly datos = new Map<string, unknown>();

  obtener<T>(clave: string): Promise<T | undefined> {
    return Promise.resolve(this.datos.get(clave) as T | undefined);
  }

  guardar<T>(clave: string, valor: T): Promise<void> {
    this.datos.set(clave, valor);
    return Promise.resolve();
  }

  eliminar(clave: string): Promise<void> {
    this.datos.delete(clave);
    return Promise.resolve();
  }
}

export type Fila = Record<string, unknown>;

/**
 * Un `mysql2` de mentira para TypeORM: apunta el SQL que recibe y contesta con lo
 * que se le ponga en `filas` y en `cuenta`.
 */
export class MysqlFalso {
  consultas: { sql: string; parametros: unknown[] }[] = [];
  /** Lo que contesta a un `SELECT`. */
  filas: Fila[] = [];
  /** Lo que contesta a un `COUNT`. */
  cuenta = 0;

  private readonly conexion = Object.assign(new EventEmitter(), {
    release: () => undefined,
    query: (
      sql: string,
      parametros: unknown[],
      listo: (error: null, filas: Fila[]) => void,
    ) => {
      this.consultas.push({ sql, parametros });
      listo(null, this.responder(sql));
    },
  });

  /** Para `new DataSource` o `TypeOrmModule.forRoot`. */
  readonly opciones = {
    type: 'mysql' as const,
    connectorPackage: 'mysql2' as const,
    database: 'prueba',
    driver: {
      createPool: () => ({
        getConnection: (listo: (error: null, conexion: unknown) => void) =>
          listo(null, this.conexion),
        end: (listo: () => void) => listo(),
      }),
    },
  };

  private responder(sql: string): Fila[] {
    // Lo que TypeORM pregunta por su cuenta: la versión y la base en uso.
    if (/version\(\)|database\(\)/i.test(sql)) {
      return [{ 'version()': '8.0.46', db_name: 'prueba' }];
    }
    if (sql.includes('COUNT(')) return [{ cnt: String(this.cuenta) }];
    return sql.startsWith('SELECT') ? this.filas : [];
  }
}
