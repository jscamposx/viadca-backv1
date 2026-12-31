import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { LIMITE_MAXIMO_POR_PAGINA } from './pagination.dto';

/**
 * Parámetros del listado público (`GET /paquetes/listado`).
 *
 * **No extiende `PaginationDto` a propósito.** Aquel declara además `search` y
 * `noPagination`, y ninguno de los dos cabe aquí:
 *
 *  - `noPagination=true` devolvería el catálogo entero, que es exactamente lo
 *    que este cambio viene a quitar. En una ruta sin autenticación sería una
 *    forma de pedir 2,7 s de trabajo al servidor por petición, y heredarla sin
 *    querer es un error fácil de cometer y difícil de ver.
 *  - `search` implicaría un `LIKE` sobre la tabla, también sin autenticar, y
 *    nadie lo ha pedido. Si algún día hace falta, se añade midiendo su coste.
 *
 * Con `whitelist: true` en el pipe global, lo que no está declarado aquí se
 * descarta: declarar solo estos dos es lo que impide que lleguen los otros.
 */
export class PaquetesPublicoQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page debe ser un número entero' })
  @Min(1, { message: 'page debe ser 1 o mayor' })
  page?: number = 1;

  /**
   * Mismo tope que el resto de listados, y por la misma razón: pasarse devuelve
   * **400**, no una página recortada en silencio.
   *
   * El valor por defecto es 12 y no 6 —el del panel— porque esto pinta la
   * cuadrícula de tarjetas del catálogo, donde 6 se queda corto para una
   * primera pantalla. Es el único número de este archivo elegido por cómo se
   * ve, no por coste: 12 y 6 cuestan lo mismo ahora que la consulta no arrastra
   * el catálogo entero.
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit debe ser un número entero' })
  @Min(1, { message: 'limit debe ser 1 o mayor' })
  @Max(LIMITE_MAXIMO_POR_PAGINA, {
    message: `limit no puede pasar de ${LIMITE_MAXIMO_POR_PAGINA}`,
  })
  limit?: number = 12;
}
