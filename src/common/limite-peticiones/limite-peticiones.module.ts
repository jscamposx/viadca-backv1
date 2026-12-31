import { isIP } from 'node:net';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import {
  normalizeIp,
  ThrottlerGuard,
  ThrottlerModule,
} from '@nestjs/throttler';
import { Request } from 'express';
import { AppConfig } from '../../core/config';

/**
 * En IPv6 se cuenta por bloques /56, lo que suele recibir una casa. Con el /64 de
 * la librería, una sola conexión tendría 256 cuentas.
 */
const BLOQUE_IPV6 = 56;

/**
 * Límite de peticiones por cliente y por ruta. Cada ruta puede poner el suyo con
 * `@Throttle({ default: … })` o quitarlo con `@SkipThrottle()`.
 */
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const { clientIpHeader } = configService.get<AppConfig>('app')!;

        return {
          // Uno solo. La librería llama `default` a los que no llevan nombre:
          // con dos, compartían contador y cada petición contaba doble.
          throttlers: [{ ttl: 60_000, limit: 60 }],
          getTracker: (req) => ipDelCliente(req as Request, clientIpHeader),
        };
      },
    }),
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class LimitePeticionesModule {}

/**
 * La IP del cliente según la plataforma, no según el cliente.
 *
 * `X-Forwarded-For` no sirve: cada proxy añade una dirección al final y deja las
 * que ya venían, así que las primeras las puede escribir quien hace la petición.
 * Tampoco `req.ip`, que con `trust proxy` sale de ahí.
 */
function ipDelCliente(req: Request, cabecera: string): string {
  const valor = req.headers[cabecera];

  // Si la cabecera llega dos veces, Node junta los valores y uno es inventado:
  // `isIP` rechaza la lista y se cuenta por la dirección de la conexión.
  return normalizeIp(
    typeof valor === 'string' && isIP(valor)
      ? valor
      : req.socket.remoteAddress!,
    BLOQUE_IPV6,
  );
}
