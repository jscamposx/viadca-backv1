import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ResenasConfig } from '../../core/config';
import {
  LugarConResenas,
  ResenasGooglePort,
  ResenasRepositoryPort,
  ResultadoSincronizacion,
} from '../domain/resena';
import { ResenasService } from './resenas.service';

const DIAS_ENTRE_SINCRONIZACIONES = 30;
const MS_POR_DIA = 24 * 60 * 60 * 1000;

/**
 * Trae las reseñas de Google una vez al mes y las acumula.
 *
 * Acumula porque Google solo entrega 5 por llamada: reemplazar la tabla dejaría
 * siempre esas cinco.
 *
 * **Varias instancias.** El proyecto no tiene cerrojo entre procesos y aquí no
 * se añade uno. Si dos sincronizan a la vez se gasta una llamada de más, pero el
 * upsert es atómico y los datos quedan igual.
 */
@Injectable()
export class SincronizarResenasService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SincronizarResenasService.name);
  private readonly config: ResenasConfig;

  /** El cron, el arranque y la ruta de administración pueden coincidir. */
  private enCurso = false;

  constructor(
    private readonly repositorio: ResenasRepositoryPort,
    private readonly google: ResenasGooglePort,
    private readonly listado: ResenasService,
    configService: ConfigService,
  ) {
    this.config = configService.get<ResenasConfig>('resenas')!;
  }

  onApplicationBootstrap(): void {
    if (!this.config.configurado) {
      this.logger.warn(
        'Las reseñas de Google no se sincronizan: falta GOOGLE_PLACES_API_KEY o GOOGLE_PLACE_ID.',
      );
      return;
    }

    // Sin esperar: ni Google ni una tabla sin migrar deben frenar el arranque.
    this.sincronizarSiToca().catch((error: Error) =>
      this.logger.error(
        `No se pudieron sincronizar las reseñas al arrancar: ${error.message}`,
      ),
    );
  }

  /**
   * Comprueba cada día, pero solo llama a Google si ha pasado un mes.
   *
   * Un cron mensual no combina con «si ha pasado más de un mes»: la fecha se
   * guarda segundos después del disparo, así que tras un mes de 30 días o menos
   * el plazo aún no se ha cumplido y ese mes se salta entero (quedan huecos de
   * hasta 61 días). Comprobando a diario se retrasa un día en vez de un mes, y
   * lo mismo si Google falla.
   */
  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  sincronizarSiToca(): Promise<ResultadoSincronizacion> {
    return this.sinSolapar(async (placeId) => {
      const resumen = await this.repositorio.obtenerResumen(placeId);

      return resumen && !haPasadoUnMes(resumen.sincronizadoEn)
        ? { estado: 'al-dia' }
        : this.traerDeGoogle(placeId);
    });
  }

  /** Para la ruta de administración: sin mirar cuándo fue la última. */
  sincronizarAhora(): Promise<ResultadoSincronizacion> {
    return this.sinSolapar((placeId) => this.traerDeGoogle(placeId));
  }

  private async sinSolapar(
    tarea: (placeId: string) => Promise<ResultadoSincronizacion>,
  ): Promise<ResultadoSincronizacion> {
    const { configurado, placeId } = this.config;

    if (!configurado || !placeId) {
      return { estado: 'sin-credenciales' };
    }

    if (this.enCurso) {
      return { estado: 'en-curso' };
    }

    // Antes del primer `await`: después, dos llamadas seguidas pasarían las dos.
    this.enCurso = true;

    try {
      return await tarea(placeId);
    } finally {
      this.enCurso = false;
    }
  }

  private async traerDeGoogle(
    placeId: string,
  ): Promise<ResultadoSincronizacion> {
    let lugar: LugarConResenas;

    try {
      lugar = await this.google.obtenerLugar(placeId);
    } catch (error) {
      const motivo = (error as Error).message;
      this.logger.error(`No se pudieron traer las reseñas: ${motivo}`);
      return { estado: 'fallo-google', motivo };
    }

    const { nuevas, actualizadas } = await this.repositorio.upsertResenas(
      lugar.resenas,
    );

    // La fecha va al final: si algo falla antes, mañana se vuelve a intentar.
    await this.repositorio.guardarResumen({
      ...lugar.datos,
      sincronizadoEn: new Date(),
    });
    this.listado.invalidar();

    this.logger.log(
      `Reseñas sincronizadas: ${nuevas} nuevas y ${actualizadas} actualizadas.`,
    );

    return { estado: 'sincronizado', nuevas, actualizadas };
  }
}

function haPasadoUnMes(desde: Date): boolean {
  return (
    Date.now() - desde.getTime() >= DIAS_ENTRE_SINCRONIZACIONES * MS_POR_DIA
  );
}
