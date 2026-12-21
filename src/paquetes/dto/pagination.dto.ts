import { IsOptional, IsString, IsInt, Max, Min } from 'class-validator';
import { Type, Transform } from 'class-transformer';

/**
 * Tope de filas por página.
 *
 * Antes `limit` no tenía techo, con el argumento de que acotarlo no servía de
 * nada mientras `noPagination=true` devolviera la tabla entera. Era cierto, y
 * por eso los dos se acotan a la vez: esto es una sola decisión, no dos.
 *
 * Pasarse del tope devuelve **400**, no una página recortada. Pedir 5.000
 * elementos y recibir 100 sin aviso es un error que aparece semanas después
 * como «faltan datos»; un 400 aparece en el acto.
 */
export const LIMITE_MAXIMO_POR_PAGINA = 100;

/**
 * Tope de filas para `noPagination=true`.
 *
 * Holgado a propósito: el objetivo no es acotar el uso normal del panel, sino
 * que una tabla que crece no acabe cargándose entera en memoria sin que nadie
 * se entere. Si algún día salta, el mensaje dice qué hacer.
 */
export const MAXIMO_SIN_PAGINAR = 1000;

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
  @Max(LIMITE_MAXIMO_POR_PAGINA, {
    message: `limit no puede pasar de ${LIMITE_MAXIMO_POR_PAGINA}`,
  })
  limit?: number = 6;

  @IsOptional()
  @IsString()
  search?: string;

  /**
   * Devuelve el listado entero, sin paginar.
   *
   * Se conserva porque el panel lo usa para rellenar selectores, pero ya no es
   * ilimitado: por encima de `MAXIMO_SIN_PAGINAR` la petición **falla con un
   * 400** en vez de devolver menos filas de las pedidas. Truncar en silencio
   * sería peor que fallar: un selector a medio llenar no se nota hasta que
   * falta justo la opción que alguien buscaba.
   */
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
