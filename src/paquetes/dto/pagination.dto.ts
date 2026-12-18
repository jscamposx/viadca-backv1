import { IsOptional, IsString, IsInt, Min } from 'class-validator';
import { Type, Transform } from 'class-transformer';

/**
 * Parámetros de control comunes a todos los listados paginados.
 *
 * **No declara filtros.** Cada recurso extiende esta clase y declara
 * explícitamente los suyos, porque cada uno acepta un conjunto distinto:
 * `PaquetesQueryDto` (13), `MayoristasQueryDto` (3) y los listados de usuarios
 * (ninguno, solo búsqueda).
 *
 * Antes esta clase tenía `[key: string]: any`, que aceptaba cualquier query
 * param. Con `whitelist: true` en el pipe global, una propiedad sin decorador
 * de validación se descarta, así que declararlas es lo que las mantiene vivas:
 * si un filtro no está en el DTO del recurso, no llega al servicio.
 */
export class PaginationDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page debe ser un número entero' })
  @Min(1, { message: 'page debe ser 1 o mayor' })
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit debe ser un número entero' })
  @Min(1, { message: 'limit debe ser 1 o mayor' })
  // Sin tope superior, a propósito: `noPagination=true` ya devuelve el listado
  // entero, así que limitar solo `limit` no protegería de nada. Acotar
  // resultados grandes es una decisión que hay que tomar para los dos a la vez.
  limit?: number = 6;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  noPagination?: boolean;
}

export class PaginatedResponse<T> {
  data: T[];
  pagination: {
    currentPage: number;
    totalPages: number;
    totalItems: number;
    itemsPerPage: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}
