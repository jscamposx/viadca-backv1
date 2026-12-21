import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
  Query,
  Req,
  Res,
  UseInterceptors,
  NotFoundException,
  ValidationPipe,
  UseGuards,
  ForbiddenException,
  UnauthorizedException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { PaquetesService } from './paquetes.service';
import { PaquetesPublicoService } from './application/paquetes-publico.service';
import { PaquetesConsultasService } from './application/paquetes-consultas.service';
import { ListadoPaquetesService } from './application/listado-paquetes.service';
import { CrearPaqueteService } from './application/crear-paquete.service';
import { ActualizarPaqueteService } from './application/actualizar-paquete.service';
import { CreatePaqueteDto } from './dto/create-paquete.dto';
import { UpdatePaqueteDto } from './dto/update-paquete.dto';
import { CreateImagenDto } from './dto/create-imagen.dto';
import { PaquetesQueryDto } from './dto/paquetes-query.dto';
import { PaquetesPublicoQueryDto } from './dto/paquetes-publico-query.dto';
import { LargePayloadInterceptor } from '../utils/large-payload.interceptor';
import { ExcelService } from '../excel/excel.service';
import { PdfService } from '../pdf/pdf.service';
import { OptionalAuthGuard } from '../auth/guards/optional-auth.guard';
import { AdminGuard } from '../auth/guards/admin.guard';
import { AuthGuard } from '../auth/guards/auth.guard';
import { Throttle, SkipThrottle } from '@nestjs/throttler';
import { CacheInterceptor, CacheTTL } from '@nestjs/cache-manager';
import {
  CachePrivada,
  CachePublica,
} from '../common/http-cache/politica-cache';

@Controller('paquetes')
export class PaquetesPublicController {
  private readonly logger = new Logger(PaquetesPublicController.name);

  constructor(private readonly catalogo: PaquetesPublicoService) {}

  // Listado público simplificado para tarjetas (sin autenticación)
  //
  // La única ruta realmente pública de la aplicación: no mira la identidad de
  // quien pregunta, así que su respuesta es idéntica para todo el mundo y se
  // puede cachear en intermediarios. Los 300 s son los mismos 5 min que ya
  // guarda la caché en memoria, para que las dos capas caduquen a la vez en
  // lugar de que una sirva lo que la otra ya tiró.
  // El `@CacheKey` fijo que había aquí **ya no sirve** desde que la ruta acepta
  // `page` y `limit`: una clave constante guardaría una página y la serviría
  // para todas las demás. Quitarlo es el arreglo, no un descuido — sin él,
  // `CacheInterceptor` usa como clave la URL completa de la petición, query
  // incluida, que es justo lo que hace falta. Comprobado en
  // `cache.interceptor.js`: `trackBy` solo mira `CACHE_KEY_METADATA` si está
  // puesto, y si no devuelve `httpAdapter.getRequestUrl(request)`.
  @Get('/listado')
  @CachePublica(300)
  @UseInterceptors(CacheInterceptor)
  @CacheTTL(5 * 60 * 1000) // 5 minutos (el TTL va en milisegundos)
  @Throttle({ default: { limit: 100, ttl: 60_000 } })
  findAllPublicSimple(@Query() query: PaquetesPublicoQueryDto) {
    return this.catalogo.findAllPublicSimple(query);
  }

  /**
   * Listado de paquetes PRIVADOS autorizados para el usuario
   * - Usuario normal: SOLO paquetes privados donde está autorizado
   * - Admin: TODOS los paquetes privados (para gestión)
   * Los paquetes públicos NO se incluyen aquí (usar /paquetes/listado)
   */
  @Get('/mis-paquetes')
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 100, ttl: 60_000 } })
  findAllForUser(@Req() req: any) {
    const user = req.user;

    // El ID está en 'sub' (estándar JWT) o 'id'
    const userId = user.sub || user.id;
    const userRole = user.rol || user.role;

    if (!userId) {
      throw new UnauthorizedException('Usuario no autenticado correctamente');
    }

    return this.catalogo.findAllForUser(userId, userRole);
  }

  /**
   * Cacheable **solo en el navegador de quien pide**, nunca en un intermediario.
   *
   * La misma URL devuelve cosas distintas según quién pregunte: para un paquete
   * privado, un usuario autorizado recibe 200 con el cuerpo y un visitante
   * anónimo recibe 403. `public` aquí haría que una caché compartida guardara el
   * 200 de un autorizado y se lo sirviera a cualquiera, que es exactamente la
   * fuga que `OptionalAuthGuard` hace posible sin querer.
   *
   * Un minuto, y no cinco: es lo que tarda en dejar de verse un paquete que
   * acaba de pasar a privado.
   */
  @Get(':codigoUrl')
  @CachePrivada(60)
  @UseGuards(OptionalAuthGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async findOneByCodigoUrl(
    @Param('codigoUrl') codigoUrl: string,
    @Req() req: any,
  ) {
    const user = req.user;

    // El ID está en 'sub' (estándar JWT) o 'id'
    const userId = user?.sub || user?.id;
    const userRole = user?.rol || user?.role;

    // Verificar si el usuario puede acceder a este paquete
    const canAccess = await this.catalogo.canUserAccessPaquete(
      codigoUrl,
      userId,
      userRole,
    );

    if (!canAccess) {
      // Se registra el recurso, nunca la identidad ni el token del solicitante.
      this.logger.warn(`Acceso denegado al paquete privado ${codigoUrl}`);
      throw new ForbiddenException(
        'Este paquete es privado. Inicia sesión con una cuenta autorizada para verlo.',
      );
    }

    return this.catalogo.findOnePublicByCodigoUrl(codigoUrl);
  }
}

/**
 * Todo lo que cuelga de `admin/paquetes` exige token válido **y** rol de
 * administrador.
 *
 * El guard va en la clase y no en cada método a propósito: hasta ahora estaba
 * repetido método a método y seis rutas `GET` se quedaron sin él —`findAll`
 * devolvía el catálogo entero, privados incluidos, a cualquiera—. Puesto arriba,
 * una ruta nueva nace cerrada en lugar de nacer abierta y depender de que alguien
 * se acuerde del decorador.
 *
 * No hay en este controlador ninguna ruta que deba seguir siendo pública: el
 * catálogo que consume el visitante anónimo vive en `PaquetesPublicController`,
 * que es otra clase.
 */
@Controller('admin/paquetes')
@UseGuards(AdminGuard)
@Throttle({ default: { limit: 600, ttl: 60_000 } })
export class PaquetesController {
  private readonly logger = new Logger(PaquetesController.name);

  constructor(
    private readonly paquetesService: PaquetesService,
    private readonly consultas: PaquetesConsultasService,
    private readonly listado: ListadoPaquetesService,
    private readonly crear: CrearPaqueteService,
    private readonly actualizar: ActualizarPaqueteService,
    private readonly excelService: ExcelService,
    private readonly pdfService: PdfService,
  ) {}

  @Get('stats/overview')
  @UseInterceptors(CacheInterceptor)
  @CacheTTL(30 * 1000) // 30 segundos
  getStats() {
    return this.consultas.getPaquetesStats();
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(LargePayloadInterceptor)
  @SkipThrottle()
  async create(
    @Body(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: false,
        skipMissingProperties: false, // En creación NO saltamos campos requeridos
        // Se mantiene la forma de la respuesta de error que ya consume el frontend;
        // lo que se quita es el volcado del payload a stdout.
        exceptionFactory: (errors) => new BadRequestException(errors),
      }),
    )
    createPaqueteDto: CreatePaqueteDto,
    @Req() req: Request,
  ) {
    req.setTimeout(600000);

    return this.crear.create(createPaqueteDto);
  }

  @Post(':id/imagenes')
  @HttpCode(HttpStatus.CREATED)
  @SkipThrottle()
  createImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(ValidationPipe) createImagenDto: CreateImagenDto,
  ) {
    return this.paquetesService.createImage(id, createImagenDto);
  }

  @Get()
  // Caché removido para admin no-stats
  findAll(
    @Query(
      new ValidationPipe({
        transform: true,
        transformOptions: {
          enableImplicitConversion: true, // Convierte automáticamente tipos
        },
        forbidNonWhitelisted: false, // Permitir filtros dinámicos
        whitelist: false, // No remover propiedades no decoradas
        forbidUnknownValues: false, // No rechazar valores desconocidos
      }),
    )
    paginationDto: PaquetesQueryDto,
  ) {
    return this.listado.findAllPaginated(paginationDto);
  }

  @Get(':id')
  // Caché removido
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const paquete = await this.consultas.findOne(id);

    // Transformar usuariosAutorizados a usuariosAutorizadosIds para el frontend
    return {
      ...paquete,
      usuariosAutorizadosIds:
        paquete.usuariosAutorizados?.map((u) => u.id) || [],
    };
  }

  @Patch('/:id')
  @UseInterceptors(LargePayloadInterceptor)
  @SkipThrottle()
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: false, // No rechazar propiedades extra
        skipMissingProperties: true, // Permitir campos opcionales
        exceptionFactory: (errors) => new BadRequestException(errors),
      }),
    )
    updatePaqueteDto: UpdatePaqueteDto,
    @Req() req: Request,
  ) {
    req.setTimeout(600000);

    return this.actualizar.update(id, updatePaqueteDto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @SkipThrottle()
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    const success = await this.paquetesService.softDelete(id);
    if (!success) {
      throw new NotFoundException(`Paquete con id ${id} no encontrado`);
    }
    return { message: 'Paquete eliminado correctamente' };
  }

  @Patch(':id/restore')
  @HttpCode(HttpStatus.OK)
  @SkipThrottle()
  async restore(@Param('id', ParseUUIDPipe) id: string) {
    const success = await this.paquetesService.restore(id);
    if (!success) {
      throw new NotFoundException(
        `Paquete con id ${id} no encontrado o no está eliminado`,
      );
    }
    return { message: 'Paquete restaurado correctamente' };
  }

  @Get('deleted/list')
  // Caché removido
  async getDeleted() {
    return this.paquetesService.findDeleted();
  }

  @Get('custom/hoteles')
  @SkipThrottle()
  // Devuelve SOLO los hoteles personalizados (isCustom=true) y datos mínimos del paquete
  async getCustomHotels() {
    return this.consultas.findAllCustomHotelsFull();
  }

  @Delete(':id/hard')
  @HttpCode(HttpStatus.NO_CONTENT)
  @SkipThrottle()
  async hardDelete(@Param('id', ParseUUIDPipe) id: string) {
    const success = await this.paquetesService.hardDelete(id);
    if (!success) {
      throw new NotFoundException(`Paquete con id ${id} no encontrado`);
    }
    return { message: 'Paquete eliminado permanentemente' };
  }

  @Get('excel/:id')
  // Caché removido
  async generateExcel(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
    @Query('cliente') clienteName?: string,
  ) {
    try {
      const paquete = await this.consultas.findOne(id);

      if (!paquete) {
        res.status(404).json({ message: 'Paquete no encontrado' });
        return;
      }

      const excelBuffer = await this.excelService.generatePaqueteExcel(
        paquete,
        clienteName,
      );

      const fileName = `paquete_${paquete.codigoUrl}_${new Date().toISOString().split('T')[0]}.xlsx`;

      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${fileName}"`,
      );
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader('Content-Length', excelBuffer.length);

      res.end(excelBuffer);
    } catch (error) {
      this.logger.error(
        `Error generando Excel del paquete ${id}`,
        error?.stack,
      );

      if (!res.headersSent) {
        res.status(500).json({
          message: 'Error interno del servidor al generar el Excel',
          error: error.message,
        });
      }
    }
  }

  @Get('pdf/:id')
  @SkipThrottle()
  async generatePDF(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    try {
      const paquete = await this.consultas.obtenerParaCotizacion(id);
      const pdfBuffer = await this.pdfService.generarCotizacionPDF(paquete);

      const fileName = `cotizacion_${id}_${new Date().toISOString().split('T')[0]}.pdf`;

      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${fileName}"`,
      );
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Length', pdfBuffer.length);

      res.end(pdfBuffer);
    } catch (error) {
      this.logger.error(`Error generando PDF del paquete ${id}`, error?.stack);

      if (!res.headersSent) {
        res.status(500).json({
          message: 'Error interno del servidor al generar el PDF',
          error: error.message,
        });
      }
    }
  }
}
