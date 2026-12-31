import { Column, Entity, Index } from 'typeorm';
import { SoftDeleteEntity } from '../../entities/base/soft-delete.entity';

/**
 * Una reseña de Google.
 *
 * El `UNIQUE` de `resena_id` es lo que permite acumular: la sincronización
 * actualiza la reseña que ya estaba en vez de insertarla otra vez.
 *
 * No se guarda el «hace 2 meses» que también manda Google: aquí las reseñas se
 * quedan para siempre y ese texto se volvería mentira. Quien pinte la fecha
 * relativa que la calcule desde `publicado_en`.
 */
@Entity('google_resenas')
export class GoogleResena extends SoftDeleteEntity {
  /** Los identificadores de Google distinguen mayúsculas; de ahí la colación. */
  @Index('UQ_google_resenas_resena_id', { unique: true })
  @Column({
    name: 'resena_id',
    type: 'varchar',
    length: 255,
    collation: 'utf8mb4_bin',
  })
  resenaId: string;

  @Column({
    name: 'place_id',
    type: 'varchar',
    length: 255,
    collation: 'utf8mb4_bin',
  })
  placeId: string;

  @Column({
    name: 'autor_nombre',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  autorNombre: string | null;

  @Column({
    name: 'autor_foto_url',
    type: 'varchar',
    length: 1024,
    nullable: true,
  })
  autorFotoUrl: string | null;

  @Column({ name: 'autor_url', type: 'varchar', length: 1024, nullable: true })
  autorUrl: string | null;

  /** mysql2 entrega los `decimal` como cadena; los convierte el repositorio. */
  @Column({ type: 'decimal', precision: 2, scale: 1 })
  calificacion: string;

  @Column({ type: 'text', nullable: true })
  texto: string | null;

  @Column({ type: 'varchar', length: 35, nullable: true })
  idioma: string | null;

  @Column({ name: 'texto_original', type: 'text', nullable: true })
  textoOriginal: string | null;

  @Column({
    name: 'idioma_original',
    type: 'varchar',
    length: 35,
    nullable: true,
  })
  idiomaOriginal: string | null;

  @Column({ type: 'boolean', default: false })
  traducida: boolean;

  @Column({ name: 'publicado_en', type: 'datetime', nullable: true })
  publicadoEn: Date | null;

  /** `AAAA-MM`. No es un `date` porque el día no se sabe. */
  @Column({ name: 'mes_visita', type: 'char', length: 7, nullable: true })
  mesVisita: string | null;

  @Column({ name: 'url_resena', type: 'varchar', length: 1024, nullable: true })
  urlResena: string | null;

  @Column({
    name: 'url_denuncia',
    type: 'varchar',
    length: 1024,
    nullable: true,
  })
  urlDenuncia: string | null;
}
