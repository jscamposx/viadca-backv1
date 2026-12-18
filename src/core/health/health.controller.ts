import { Controller, Get } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckResult,
  HealthCheckService,
  HealthIndicatorResult,
  MemoryHealthIndicator,
  TypeOrmHealthIndicator,
} from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { MailerPort } from '@shared/ports/mailer.port';
import { SkipQueue } from '../../common/decorators/skip-queue.decorator';

/**
 * Health checks.
 *
 * Separa deliberadamente dos preguntas que suelen confundirse:
 *
 *  - **`/health/live`** — ¿el proceso está vivo? No toca la base de datos ni el
 *    SMTP. Si respondiera 503 por una dependencia caída, el orquestador
 *    reiniciaría un proceso que está perfectamente sano, y reiniciarlo no
 *    arreglaría la base de datos.
 *  - **`/health/ready`** — ¿puede atender peticiones? Aquí sí se comprueba
 *    MySQL, porque sin base de datos no hay nada que servir.
 *
 * El SMTP se informa pero **no** afecta al resultado: un correo que no sale no
 * debe sacar la instancia de rotación, solo impedir los correos.
 */
// No llevan autenticación: el único guard global es el de rate limiting, y las
// rutas son públicas salvo `@UseGuards` explícito.
//
// `@SkipThrottle` es imprescindible, no cosmético: un orquestador consulta
// estos endpoints cada pocos segundos y acabaría recibiendo 429, con lo que
// interpretaría que la instancia está caída y la reiniciaría en bucle.
//
// `@SkipQueue` evita que un health check espere detrás de una exportación de
// Excel en la cola global y acabe expirando.
@SkipThrottle()
@SkipQueue()
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: TypeOrmHealthIndicator,
    private readonly memoria: MemoryHealthIndicator,
    private readonly mailer: MailerPort,
  ) {}

  @Get('live')
  @HealthCheck()
  vivo(): Promise<HealthCheckResult> {
    // 320 MB de heap: el objetivo es una instancia con RAM mínima, así que un
    // crecimiento sostenido por encima de eso es señal de fuga.
    return this.health.check([
      () => this.memoria.checkHeap('heap', 320 * 1024 * 1024),
    ]);
  }

  @Get('ready')
  @HealthCheck()
  listo(): Promise<HealthCheckResult> {
    return this.health.check([
      () => this.db.pingCheck('database', { timeout: 3000 }),
      () => this.comprobarCorreo(),
    ]);
  }

  @Get()
  @HealthCheck()
  resumen(): Promise<HealthCheckResult> {
    return this.health.check([
      () => this.db.pingCheck('database', { timeout: 3000 }),
      () => this.memoria.checkHeap('heap', 320 * 1024 * 1024),
      () => this.comprobarCorreo(),
    ]);
  }

  /**
   * Informativo, nunca en estado `down`: devolver `up` con
   * `alcanzable: false` mantiene el health check en verde y a la vez deja el
   * dato visible. Marcarlo como caído sacaría la instancia de rotación por un
   * SMTP que no responde, que es un problema de correos, no de la API.
   */
  private async comprobarCorreo(): Promise<HealthIndicatorResult> {
    const alcanzable = await this.mailer.verificarConexion();
    return { smtp: { status: 'up', alcanzable } };
  }
}
