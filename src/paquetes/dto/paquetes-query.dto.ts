import { IsOptional, IsIn, IsString } from 'class-validator';
import { Transform } from 'class-transformer';
import { PaginationDto } from './pagination.dto';

/**
 * Filtros del listado paginado de paquetes.
 *
 * Esta lista debe reflejar `PaquetesService.FILTROS_PERMITIDOS`. Son dos
 * defensas en capas y cada una hace algo distinto:
 *
 *  - el DTO descarta en el borde lo que no esté declarado (`whitelist: true`);
 *  - el servicio traduce la clave a una columna y lanza 400 si no la conoce,
 *    lo que además protege a quien llame al servicio sin pasar por HTTP.
 *
 * Si añades un filtro, tiene que entrar en los dos sitios: declarado aquí pero
 * ausente del servicio da 400, y al revés nunca llega.
 */
export class PaquetesQueryDto extends PaginationDto {
  // ─── Ordenamiento (solo paquetes lo implementa) ───
  @IsOptional()
  @IsIn(['titulo', 'precio_total', 'fecha_inicio', 'activo', 'created_at'], {
    message:
      'sortBy debe ser: titulo, precio_total, fecha_inicio, activo o created_at',
  })
  sortBy?: 'titulo' | 'precio_total' | 'fecha_inicio' | 'activo' | 'created_at';

  @IsOptional()
  @IsIn(['ASC', 'DESC', 'asc', 'desc'], {
    message: 'sortOrder debe ser: ASC o DESC',
  })
  @Transform(({ value }) => value?.toUpperCase())
  sortOrder?: 'ASC' | 'DESC';

  // ─── Campos del propio paquete ───
  @IsOptional()
  activo?: string | boolean;

  @IsOptional()
  favorito?: string | boolean;

  @IsOptional()
  @IsIn(['publico', 'privado', 'link-privado'], {
    message: 'tipoAcceso debe ser: publico, privado o link-privado',
  })
  tipoAcceso?: string;

  @IsOptional()
  @IsIn(['MXN', 'USD'], { message: 'moneda debe ser: MXN o USD' })
  moneda?: string;

  @IsOptional()
  @IsString()
  titulo?: string;

  @IsOptional()
  personas?: string | number;

  @IsOptional()
  precio_total?: string | number;

  @IsOptional()
  descuento?: string | number;

  // ─── Campos del mayorista (vía join) ───
  @IsOptional()
  @IsString()
  mayorista?: string;

  @IsOptional()
  @IsString()
  mayoristaNombre?: string;

  @IsOptional()
  @IsString()
  mayoristaId?: string;

  @IsOptional()
  @IsString()
  tipoProducto?: string;

  /**
   * Declarado a propósito aunque el servicio NO lo soporta todavía.
   *
   * `pais` no está en `FILTROS_PERMITIDOS` porque filtrar por país exige un
   * join con `destinos`, que no existe. Declararlo aquí hace que llegue al
   * servicio y reciba un 400 explícito («Filtro no permitido: pais») en vez de
   * que el pipe lo descarte en silencio y la respuesta salga sin filtrar, que
   * es el fallo peor: el cliente creería que el filtro se aplicó.
   */
  @IsOptional()
  @IsString()
  pais?: string;
}
