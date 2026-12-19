import { IsOptional, IsString } from 'class-validator';
import { PaginationDto } from '../../../paquetes/dto/pagination.dto';

/**
 * Filtros del listado paginado de mayoristas.
 *
 * Refleja `MayoristasService.FILTROS_PERMITIDOS`. Este recurso no implementa
 * ordenamiento: `sortBy` y `sortOrder` no se declaran, así que el pipe los
 * descarta igual que antes los ignoraba el servicio.
 */
export class MayoristasQueryDto extends PaginationDto {
  @IsOptional()
  @IsString()
  nombre?: string;

  @IsOptional()
  @IsString()
  tipoProducto?: string;

  @IsOptional()
  @IsString()
  clave?: string;
}
