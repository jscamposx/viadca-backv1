import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ContactoService } from '../application/contacto.service';
import { ContactoDto } from './dto/contacto.dto';
import { CachePublica } from '../../common/http-cache/politica-cache';
import { AdminGuard } from '../../auth/guards/admin.guard';

@Controller('contacto')
export class ContactoController {
  constructor(private readonly service: ContactoService) {}

  // Antes esta ruta llevaba `@UseInterceptors(CacheInterceptor)` con
  // `@CacheKey('contacto')`, y el servicio cacheaba además por su cuenta bajo
  // ESA MISMA clave. Dos capas escribiendo la misma entrada: funcionaba porque
  // guardaban la misma forma, pero cualquier cambio en una la habría roto en
  // silencio. La caché se queda en el caso de uso, que es quien sabe cuándo
  // invalidarla.
  //
  // Pública y sin identidad de por medio: la configuración de contacto del sitio
  // es la misma para cualquiera. 300 s, los mismos que el `TTL_MS` del servicio.
  @Get()
  @CachePublica(300)
  async get() {
    return this.service.get();
  }

  @Post()
  @UseGuards(AdminGuard)
  async set(@Body() dto: ContactoDto) {
    return this.service.set(dto);
  }

  @Patch()
  @UseGuards(AdminGuard)
  async patch(@Body() dto: ContactoDto) {
    return this.service.update(dto);
  }

  @Delete()
  @UseGuards(AdminGuard)
  async clear() {
    await this.service.clear();
    return { ok: true };
  }
}
