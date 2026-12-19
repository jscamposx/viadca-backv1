import { Destino } from '../../entities/destino.entity';
import { Hotel } from '../../entities/hotel.entity';
import { Imagen } from '../../entities/imagen.entity';
import { Itinerario } from '../../entities/itinerario.entity';

/**
 * Persistencia de las **partes del agregado paquete**: hotel, imágenes,
 * itinerarios y destinos.
 *
 * No son entidades ajenas aunque vivan en `src/entities/`: un hotel pertenece a
 * un paquete, y un itinerario no existe sin él. Lo que había antes era
 * `PaquetesService` inyectando `Repository<Hotel>`, `Repository<Imagen>`,
 * `Repository<Itinerario>` y `Repository<Destino>` para diez llamadas en total,
 * lo que obligaba a `PaquetesModule` a registrar cuatro entidades más y ataba
 * los casos de uso a la API de TypeORM.
 *
 * **Por qué el puerto incluye `nuevoHotel` y `nuevaImagen`, que son fábricas y
 * no persistencia.** Lo limpio sería `new Hotel()` en la capa de aplicación,
 * pero `repository.create()` puede aplicar valores por defecto declarados en los
 * decoradores de columna, y no pude comprobar barato que las dos formas sean
 * equivalentes. Suponerlo y equivocarme significaría guardar filas con campos a
 * `undefined` donde antes tenían su valor por defecto, sin que nada avisara.
 * Así que la instanciación pasa por aquí y la implementación sigue usando
 * `create()`: el comportamiento es idéntico y el servicio deja igualmente de
 * conocer los repositorios.
 */
export abstract class PaquetePartesPort {
  abstract nuevoHotel(datos?: Partial<Hotel>): Hotel;

  abstract eliminarHotel(hotel: Hotel): Promise<void>;

  abstract nuevaImagen(datos?: Partial<Imagen>): Imagen;

  abstract guardarImagen(imagen: Imagen): Promise<Imagen>;

  abstract eliminarItinerarios(itinerarios: Itinerario[]): Promise<void>;

  abstract eliminarDestinos(destinos: Destino[]): Promise<void>;
}
