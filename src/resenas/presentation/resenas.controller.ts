import {
  BadGatewayException,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AdminGuard } from '../../auth/guards/admin.guard';
import { CachePublica } from '../../common/http-cache/politica-cache';
import { ResenasService } from '../application/resenas.service';
import { SincronizarResenasService } from '../application/sincronizar-resenas.service';
import { ResenasQueryDto } from './dto/resenas-query.dto';
import { ResenasPaginadasDto } from './dto/resenas-respuesta.dto';

@Controller('resenas')
export class ResenasController {
  constructor(private readonly resenas: ResenasService) {}

  /**
   * Pública e idéntica para todo el mundo, así que la puede guardar cualquiera.
   * Los 3600 s son los mismos que la caché en memoria de `ResenasService`.
   */
  @Get()
  @CachePublica(3600)
  @Throttle({ default: { limit: 100, ttl: 60_000 } })
  listar(@Query() query: ResenasQueryDto): Promise<ResenasPaginadasDto> {
    return this.resenas.listar(query.page, query.limit);
  }
}

/** Guard en la clase, como en el resto de `admin/*`: una ruta nueva nace cerrada. */
@Controller('admin/resenas')
@UseGuards(AdminGuard)
export class ResenasAdminController {
  constructor(private readonly sincronizacion: SincronizarResenasService) {}

  /**
   * Sincroniza ya, sin esperar al mes. Lo que no sale bien es un error HTTP: un
   * 200 con el fallo dentro se leería como que ha funcionado.
   */
  @Post('sincronizar')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async sincronizar() {
    const resultado = await this.sincronizacion.sincronizarAhora();

    switch (resultado.estado) {
      case 'sin-credenciales':
        throw new ServiceUnavailableException(
          'Falta configurar GOOGLE_PLACES_API_KEY o GOOGLE_PLACE_ID',
        );
      case 'en-curso':
        throw new ConflictException('Ya hay una sincronización en curso');
      case 'fallo-google':
        throw new BadGatewayException(resultado.motivo);
      default:
        return resultado;
    }
  }
}
