import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Tablas del módulo de reseñas de Google.
 *
 *  - `google_lugares`: una fila por lugar, con la media y el total que calcula
 *    Google.
 *  - `google_resenas`: las reseñas, acumuladas. Google solo entrega 5 por
 *    llamada, así que el `UNIQUE` de `resena_id` es lo que deja añadir las
 *    nuevas y actualizar las repetidas sin perder las anteriores.
 *
 * El juego de caracteres va escrito y no heredado de la base: las reseñas traen
 * emojis, y en una base `utf8mb3` el primero haría fallar la sincronización
 * entera. Los identificadores van en `utf8mb4_bin` porque Google distingue
 * mayúsculas y la colación por defecto no.
 */
export class CreaResenasGoogle1797964795612 implements MigrationInterface {
  name = 'CreaResenasGoogle1797964795612';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`google_lugares\` (
        \`id\` varchar(36) NOT NULL,
        \`place_id\` varchar(255) COLLATE utf8mb4_bin NOT NULL,
        \`nombre\` varchar(255) NULL,
        \`rating\` decimal(2,1) NULL,
        \`user_ratings_total\` int UNSIGNED NOT NULL DEFAULT 0,
        \`url_perfil\` varchar(1024) NULL,
        \`sincronizado_en\` datetime NOT NULL,
        \`creado_en\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`actualizado_en\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        \`eliminado_en\` datetime(6) NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`UQ_google_lugares_place_id\` (\`place_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await queryRunner.query(`
      CREATE TABLE \`google_resenas\` (
        \`id\` varchar(36) NOT NULL,
        \`resena_id\` varchar(255) COLLATE utf8mb4_bin NOT NULL,
        \`place_id\` varchar(255) COLLATE utf8mb4_bin NOT NULL,
        \`autor_nombre\` varchar(255) NULL,
        \`autor_foto_url\` varchar(1024) NULL,
        \`autor_url\` varchar(1024) NULL,
        \`calificacion\` decimal(2,1) NOT NULL,
        \`texto\` text NULL,
        \`idioma\` varchar(35) NULL,
        \`texto_original\` text NULL,
        \`idioma_original\` varchar(35) NULL,
        \`traducida\` tinyint NOT NULL DEFAULT 0,
        \`publicado_en\` datetime NULL,
        \`mes_visita\` char(7) NULL,
        \`url_resena\` varchar(1024) NULL,
        \`url_denuncia\` varchar(1024) NULL,
        \`creado_en\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`actualizado_en\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        \`eliminado_en\` datetime(6) NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`UQ_google_resenas_resena_id\` (\`resena_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `google_resenas`');
    await queryRunner.query('DROP TABLE `google_lugares`');
  }
}
