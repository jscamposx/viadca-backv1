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
  @Get()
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
