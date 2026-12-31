import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { LIMITE_MAXIMO_POR_PAGINA } from '../../../paquetes/dto/pagination.dto';

/** Sin tope, `?page=1e30` llega a MySQL como un `OFFSET` inválido y da un 500. */
const PAGINA_MAXIMA = 1_000_000;

/** No extiende `PaginationDto`: `search` y `noPagination` aquí no harían nada. */
export class ResenasQueryDto {
  @Type(() => Number)
  @IsInt({ message: 'page debe ser un número entero' })
  @Min(1, { message: 'page debe ser 1 o mayor' })
  @Max(PAGINA_MAXIMA, { message: `page no puede pasar de ${PAGINA_MAXIMA}` })
  page: number = 1;

  @Type(() => Number)
  @IsInt({ message: 'limit debe ser un número entero' })
  @Min(1, { message: 'limit debe ser 1 o mayor' })
  @Max(LIMITE_MAXIMO_POR_PAGINA, {
    message: `limit no puede pasar de ${LIMITE_MAXIMO_POR_PAGINA}`,
  })
  limit: number = 10;
}
