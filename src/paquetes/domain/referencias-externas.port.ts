import { Mayoristas } from '../../entities/mayoristas.entity';
import { Usuario } from '../../entities/usuario.entity';

/**
 * Lo único que `paquetes` necesita de **otros módulos**: resolver ids de
 * mayoristas y de usuarios autorizados.
 *
 * Esto es lo que la tabla de métricas del README cuenta como «acceso directo a
 * repositorios ajenos». `PaquetesService` inyectaba `Repository<Mayoristas>` y
 * `Repository<Usuario>` para tres llamadas, y eso rompe la encapsulación de dos
 * módulos: un cambio en cómo `usuarios` guarda sus filas se nota aquí.
 *
 * El puerto es deliberadamente estrecho. La alternativa era importar
 * `UsuariosModule` y `MayoristasModule`, que es exactamente el acoplamiento que
 * la Fase 3 quitó: traerse dos servicios enteros para llamar a un método de
 * cada uno.
 *
 * Nota sobre los errores: la implementación conserva la diferencia que ya
 * existía entre los dos casos, que no es caprichosa sino que refleja qué pasa si
 * la referencia falta. Está explicada allí.
 */
export abstract class ReferenciasExternasPort {
  /**
   * Mayoristas por id.
   *
   * Lanza si alguno no existe: un paquete sin su mayorista no se puede vender.
   */
  abstract buscarMayoristasPorIds(ids: string[]): Promise<Mayoristas[]>;

  /**
   * Usuarios por id, para la lista de autorizados.
   *
   * **No** lanza si alguno falta: devuelve los que encuentre. Es el
   * comportamiento actual, y tiene sentido — que un usuario se haya dado de baja
   * no debe impedir guardar el paquete.
   */
  abstract buscarUsuariosPorIds(ids: string[]): Promise<Usuario[]>;
}
