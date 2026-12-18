/**
 * BORRADOR de la migración de reestructuración (bloque E6.4 del backlog).
 *
 * ⚠️ ESTE ARCHIVO NO SE EJECUTA Y NO DEBE EJECUTARSE TAL CUAL.
 *
 * Está fuera de `src/database/migrations/` a propósito: el glob del DataSource
 * es `migrations/*{.ts,.js}`, así que `migration:run` no lo ve. Es una
 * plantilla, no una migración.
 *
 * ────────────────────────────────────────────────────────────────────────
 * ANTES DE CONVERTIRLO EN MIGRACIÓN REAL
 * ────────────────────────────────────────────────────────────────────────
 *
 *  1. Restaura el dump de producción en un espejo local (E6.1).
 *  2. Ejecuta `pnpm run db:probe` contra ese espejo.
 *  3. Sustituye en este archivo:
 *       - los NOMBRES DE LAS CLAVES FORÁNEAS por los que imprime el sondeo 7
 *         (los de abajo son ejemplos; TypeORM genera nombres tipo `FK_<hash>`
 *         que NO se pueden adivinar);
 *       - decide los bloques marcados como CONDICIONAL según los sondeos 3, 4 y 5.
 *  4. Cópialo a `src/database/migrations/<timestamp>-Restructure.ts` con la
 *     clase renombrada a `Restructure<timestamp>`.
 *  5. Ensáyalo en el espejo: `migration:run`, recuentos, `migration:revert`.
 *
 * ────────────────────────────────────────────────────────────────────────
 * POR QUÉ ESTÁ ESCRITO A MANO
 * ────────────────────────────────────────────────────────────────────────
 *
 * `migration:generate` NO detecta renombrados: para `codigoUrl → codigo_url`
 * emite `DROP COLUMN codigoUrl` + `ADD COLUMN codigo_url`, lo que vacía la
 * columna. Con datos en producción eso es pérdida irreversible. Los renombrados
 * van con `RENAME COLUMN`, que preserva el contenido.
 *
 * ────────────────────────────────────────────────────────────────────────
 * ACOPLAMIENTO CON EL CÓDIGO
 * ────────────────────────────────────────────────────────────────────────
 *
 * Esta migración y los cambios en las entidades (SnakeNamingStrategy, tipos de
 * columna, `@Entity('itinerarios')`) tienen que desplegarse JUNTOS. Mientras la
 * migración no se haya ejecutado, las entidades deben seguir como están: si se
 * activa la naming strategy antes, la app busca `codigo_url` en una tabla que
 * todavía tiene `codigoUrl` y falla en cada consulta.
 *
 * Orden del despliegue (E6.6): parar la app → migrar → desplegar la versión
 * con las entidades nuevas. No hay despliegue progresivo posible.
 */

import { MigrationInterface, QueryRunner } from 'typeorm';

export class RestructureDraft implements MigrationInterface {
  name = 'RestructureDraft';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ═══════════════════════════════════════════════════════════════
    // 1. RENOMBRADOS DE COLUMNA — preservan los datos
    // ═══════════════════════════════════════════════════════════════
    await queryRunner.query(
      `ALTER TABLE \`paquetes\` RENAME COLUMN \`codigoUrl\` TO \`codigo_url\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`paquetes\` RENAME COLUMN \`esPublico\` TO \`es_publico\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`paquetes\` RENAME COLUMN \`tipoAcceso\` TO \`tipo_acceso\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`hoteles\` RENAME COLUMN \`placeId\` TO \`place_id\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`hoteles\` RENAME COLUMN \`isCustom\` TO \`is_custom\``,
    );

    // CONDICIONAL (sondeo 1): si el bloque E8 decide eliminar
    // `queue_task_history`, borra esta tabla en vez de renombrar sus 14
    // columnas. No tiene sentido migrar una tabla que se va a tirar.
    const columnasCola: [string, string][] = [
      ['taskId', 'task_id'],
      ['usuarioNombre', 'usuario_nombre'],
      ['usuarioRol', 'usuario_rol'],
      ['userAgent', 'user_agent'],
      ['enqueuedAt', 'enqueued_at'],
      ['startedAt', 'started_at'],
      ['completedAt', 'completed_at'],
      ['waitTimeMs', 'wait_time_ms'],
      ['executionTimeMs', 'execution_time_ms'],
      ['totalTimeMs', 'total_time_ms'],
      ['queueLengthAtEnqueue', 'queue_length_at_enqueue'],
      ['errorMessage', 'error_message'],
      ['errorStack', 'error_stack'],
    ];

    for (const [antes, despues] of columnasCola) {
      await queryRunner.query(
        `ALTER TABLE \`queue_task_history\` RENAME COLUMN \`${antes}\` TO \`${despues}\``,
      );
    }

    // ═══════════════════════════════════════════════════════════════
    // 2. RENOMBRADO DE TABLA (E4)
    // ═══════════════════════════════════════════════════════════════
    // Singular frente a `paquetes`, `destinos`, `hoteles`, `imagenes`…
    await queryRunner.query(`RENAME TABLE \`itinerario\` TO \`itinerarios\``);

    // ═══════════════════════════════════════════════════════════════
    // 3. TIPOS DE CLAVES FORÁNEAS (E3)
    // ═══════════════════════════════════════════════════════════════
    // `@Column()` sin `type` sobre un `paquete_id` que referencia un uuid hizo
    // que TypeORM las creara como varchar(255).
    //
    // ⚠️ SUSTITUYE los nombres de FK por los que da `pnpm run db:probe` (7).
    const FK_IMAGENES_PAQUETE = 'FK_SUSTITUIR_imagenes_paquete';
    const FK_DESTINOS_PAQUETE = 'FK_SUSTITUIR_destinos_paquete';
    const FK_ITINERARIOS_PAQUETE = 'FK_SUSTITUIR_itinerarios_paquete';

    await queryRunner.query(
      `ALTER TABLE \`imagenes\` DROP FOREIGN KEY \`${FK_IMAGENES_PAQUETE}\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`imagenes\` MODIFY COLUMN \`paquete_id\` CHAR(36) NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE \`imagenes\` ADD CONSTRAINT \`${FK_IMAGENES_PAQUETE}\`
         FOREIGN KEY (\`paquete_id\`) REFERENCES \`paquetes\`(\`id\`) ON DELETE CASCADE`,
    );

    await queryRunner.query(
      `ALTER TABLE \`destinos\` DROP FOREIGN KEY \`${FK_DESTINOS_PAQUETE}\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`destinos\` MODIFY COLUMN \`paquete_id\` CHAR(36) NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE \`destinos\` ADD CONSTRAINT \`${FK_DESTINOS_PAQUETE}\`
         FOREIGN KEY (\`paquete_id\`) REFERENCES \`paquetes\`(\`id\`) ON DELETE CASCADE`,
    );

    await queryRunner.query(
      `ALTER TABLE \`itinerarios\` DROP FOREIGN KEY \`${FK_ITINERARIOS_PAQUETE}\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`itinerarios\` MODIFY COLUMN \`paquete_id\` CHAR(36) NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE \`itinerarios\` ADD CONSTRAINT \`${FK_ITINERARIOS_PAQUETE}\`
         FOREIGN KEY (\`paquete_id\`) REFERENCES \`paquetes\`(\`id\`) ON DELETE CASCADE`,
    );

    // `imagenes.hotel_id` no tiene FK declarada: se añade junto con su índice.
    await queryRunner.query(
      `ALTER TABLE \`imagenes\` MODIFY COLUMN \`hotel_id\` CHAR(36) NULL`,
    );

    // ═══════════════════════════════════════════════════════════════
    // 4. ENUMS (E3) — CONDICIONAL al sondeo 3
    // ═══════════════════════════════════════════════════════════════
    // Solo si no hay valores fuera del conjunto. Con un valor extraño, el ALTER
    // falla (o lo convierte en '' según el sql_mode).
    await queryRunner.query(
      `ALTER TABLE \`paquetes\` MODIFY COLUMN \`tipo_acceso\`
         ENUM('publico','privado','link-privado') NOT NULL DEFAULT 'publico'`,
    );
    await queryRunner.query(
      `ALTER TABLE \`paquetes\` MODIFY COLUMN \`moneda\`
         ENUM('MXN','USD') NOT NULL DEFAULT 'MXN'`,
    );

    // ═══════════════════════════════════════════════════════════════
    // 5. queue_task_history.usuario_id (E3) — CONDICIONAL al sondeo 5
    // ═══════════════════════════════════════════════════════════════
    // Declarada `int` pero `usuarios.id` es uuid: nunca pudo referenciar nada.
    // La conversión NO es en sitio y NO recupera valores.
    await queryRunner.query(
      `ALTER TABLE \`queue_task_history\` DROP COLUMN \`usuarioId\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`queue_task_history\` ADD COLUMN \`usuario_id\` CHAR(36) NULL`,
    );

    // ═══════════════════════════════════════════════════════════════
    // 6. imagenes.contenido (E3) — CONDICIONAL al sondeo 4
    // ═══════════════════════════════════════════════════════════════
    // SOLO si el sondeo dice que no hay filas de más de 2048 caracteres.
    // Con base64 histórico esto TRUNCA. Ante la duda, borra este bloque.
    //
    // await queryRunner.query(
    //   `ALTER TABLE \`imagenes\` MODIFY COLUMN \`contenido\` VARCHAR(2048) NOT NULL`,
    // );

    // ═══════════════════════════════════════════════════════════════
    // 7. ÍNDICES (E5) — al final, sin bloquear la tabla
    // ═══════════════════════════════════════════════════════════════
    // Comprueba primero el sondeo 8 para no duplicar índices existentes.
    await queryRunner.query(
      `ALTER TABLE \`paquetes\`
         ADD INDEX \`idx_paquetes_listado\` (\`eliminado_en\`, \`activo\`, \`tipo_acceso\`),
         ALGORITHM=INPLACE, LOCK=NONE`,
    );
    await queryRunner.query(
      `ALTER TABLE \`paquetes\`
         ADD INDEX \`idx_paquetes_favorito\` (\`favorito\`),
         ALGORITHM=INPLACE, LOCK=NONE`,
    );
    await queryRunner.query(
      `ALTER TABLE \`mayoristas\`
         ADD INDEX \`idx_mayoristas_tipo\` (\`eliminado_en\`, \`tipo_producto\`),
         ALGORITHM=INPLACE, LOCK=NONE`,
    );
    await queryRunner.query(
      `ALTER TABLE \`imagenes\`
         ADD INDEX \`idx_imagenes_hotel\` (\`hotel_id\`),
         ALGORITHM=INPLACE, LOCK=NONE`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // El revert deshace todo salvo una cosa, y conviene tenerlo presente:
    //
    //   ⚠️ `queue_task_history.usuarioId` NO se recupera. El `up` la borró y
    //      la recreó con otro tipo; `down` la deja con valores NULL. Eran datos
    //      de auditoría sin integridad referencial (int contra uuid), pero
    //      quede dicho que la vuelta atrás no es simétrica.

    await queryRunner.query(
      `ALTER TABLE \`imagenes\` DROP INDEX \`idx_imagenes_hotel\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`mayoristas\` DROP INDEX \`idx_mayoristas_tipo\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`paquetes\` DROP INDEX \`idx_paquetes_favorito\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`paquetes\` DROP INDEX \`idx_paquetes_listado\``,
    );

    await queryRunner.query(
      `ALTER TABLE \`queue_task_history\` DROP COLUMN \`usuario_id\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`queue_task_history\` ADD COLUMN \`usuarioId\` INT NULL`,
    );

    await queryRunner.query(
      `ALTER TABLE \`paquetes\` MODIFY COLUMN \`moneda\` VARCHAR(3) NOT NULL DEFAULT 'MXN'`,
    );
    await queryRunner.query(
      `ALTER TABLE \`paquetes\` MODIFY COLUMN \`tipo_acceso\` VARCHAR(255) NOT NULL DEFAULT 'publico'`,
    );

    // Los MODIFY de las FKs se revierten con el tipo anterior (varchar(255)).
    // Mismos nombres de FK que en `up`: sustitúyelos igual.

    await queryRunner.query(`RENAME TABLE \`itinerarios\` TO \`itinerario\``);

    await queryRunner.query(
      `ALTER TABLE \`hoteles\` RENAME COLUMN \`is_custom\` TO \`isCustom\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`hoteles\` RENAME COLUMN \`place_id\` TO \`placeId\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`paquetes\` RENAME COLUMN \`tipo_acceso\` TO \`tipoAcceso\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`paquetes\` RENAME COLUMN \`es_publico\` TO \`esPublico\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`paquetes\` RENAME COLUMN \`codigo_url\` TO \`codigoUrl\``,
    );
  }
}
