import { Column, Entity, Index } from 'typeorm';
import { SoftDeleteEntity } from '../../entities/base/soft-delete.entity';

/**
 * Lo que Google dice del lugar en conjunto: una fila por `place_id`.
 *
 * `rating` y `user_ratings_total` son los de Google y cuentan todas sus reseñas.
 * No se pueden recalcular desde `google_resenas`, que solo tiene unas pocas.
 */
@Entity('google_lugares')
export class GoogleLugar extends SoftDeleteEntity {
  /** Los identificadores de Google distinguen mayúsculas; de ahí la colación. */
  @Index('UQ_google_lugares_place_id', { unique: true })
  @Column({
    name: 'place_id',
    type: 'varchar',
    length: 255,
    collation: 'utf8mb4_bin',
  })
  placeId: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  nombre: string | null;

  /** mysql2 entrega los `decimal` como cadena; los convierte el repositorio. */
  @Column({ type: 'decimal', precision: 2, scale: 1, nullable: true })
  rating: string | null;

  @Column({
    name: 'user_ratings_total',
    type: 'int',
    unsigned: true,
    default: 0,
  })
  userRatingsTotal: number;

  @Column({ name: 'url_perfil', type: 'varchar', length: 1024, nullable: true })
  urlPerfil: string | null;

  /** Última sincronización que terminó bien. */
  @Column({ name: 'sincronizado_en', type: 'datetime' })
  sincronizadoEn: Date;
}
