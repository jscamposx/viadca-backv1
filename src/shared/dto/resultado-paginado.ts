/**
 * Forma común de los listados paginados.
 *
 * Es **estructuralmente idéntica** a `PaginatedResponse<T>` de
 * `paquetes/dto/pagination.dto.ts`, a propósito: así los módulos pueden
 * adoptarla uno a uno sin que cambie ni un byte del JSON que recibe el
 * frontend. Cuando ya no quede ningún consumidor de la otra, aquella se borra.
 */
export interface ResultadoPaginado<T> {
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
