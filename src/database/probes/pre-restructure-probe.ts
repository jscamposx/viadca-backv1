/**
 * Sondeos previos a la migración de reestructuración (bloque E6.2 del backlog).
 *
 * NO modifica nada: solo lee. Se ejecuta contra el ESPEJO de producción (la
 * copia restaurada del dump), nunca directamente contra producción.
 *
 * Cada resultado decide una parte de la migración:
 *  - valores fuera de rango impiden convertir columnas a ENUM;
 *  - textos largos impiden acortar `imagenes.contenido`;
 *  - filas huérfanas hacen fallar la creación de índices y claves foráneas;
 *  - los nombres reales de las FKs son los que hay que usar en el ALTER.
 *
 * Uso:  pnpm run db:probe
 */

import 'reflect-metadata';
import * as dotenv from 'dotenv';
import { DataSource } from 'typeorm';
import { buildSslOptions } from '../db-ssl.util';

dotenv.config({
  path: [`.env.${process.env.NODE_ENV || 'development'}`, '.env.local', '.env'],
});

const TABLAS = [
  'paquetes',
  'usuarios',
  'mayoristas',
  'imagenes',
  'destinos',
  'hoteles',
  'itinerario',
  'contacto',
  'queue_task_history',
  'paquete_mayoristas',
  'paquete_usuarios_autorizados',
];

const TIPOS_ACCESO_VALIDOS = ['publico', 'privado', 'link-privado'];
const MONEDAS_VALIDAS = ['MXN', 'USD'];

function titulo(texto: string): void {
  console.log(`\n${'='.repeat(70)}\n${texto}\n${'='.repeat(70)}`);
}

function aviso(texto: string): void {
  console.log(`  ⚠  ${texto}`);
}

function ok(texto: string): void {
  console.log(`  ✓  ${texto}`);
}

async function main(): Promise<void> {
  const sslOptions = buildSslOptions(process.env);
  const database = process.env.DB_DATABASE;

  const dataSource = new DataSource({
    type: (process.env.DB_TYPE as 'mysql') || 'mysql',
    host: process.env.DB_HOST,
    port: parseInt(process.env.DB_PORT || '3306', 10),
    username: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD ?? '',
    database,
    synchronize: false,
    logging: false,
    ssl: sslOptions,
    extra: sslOptions ? { ssl: sslOptions } : undefined,
  });

  await dataSource.initialize();
  console.log(`Conectado a "${database}" en ${process.env.DB_HOST}`);

  try {
    // ---------------------------------------------------------------
    titulo('1. Recuentos de partida (guárdalos para comparar al final)');

    const existentes: string[] = [];
    for (const tabla of TABLAS) {
      const [{ existe }] = await dataSource.query(
        `SELECT COUNT(*) AS existe FROM information_schema.tables
          WHERE table_schema = ? AND table_name = ?`,
        [database, tabla],
      );

      if (Number(existe) === 0) {
        aviso(`la tabla "${tabla}" NO existe en este esquema`);
        continue;
      }

      existentes.push(tabla);
      const [{ total }] = await dataSource.query(
        `SELECT COUNT(*) AS total FROM \`${tabla}\``,
      );
      console.log(`  ${tabla.padEnd(30)} ${String(total).padStart(8)}`);
    }

    // ---------------------------------------------------------------
    titulo('2. Columnas en camelCase que la migración debe renombrar');

    const camel = await dataSource.query(
      `SELECT table_name AS tabla, column_name AS columna, column_type AS tipo
         FROM information_schema.columns
        WHERE table_schema = ?
          AND BINARY column_name <> LOWER(column_name)
        ORDER BY table_name, ordinal_position`,
      [database],
    );

    if (camel.length === 0) {
      ok('ninguna: el esquema ya está en snake_case');
    } else {
      for (const c of camel) {
        console.log(`  ${c.tabla}.${c.columna}  (${c.tipo})`);
      }
      console.log(`\n  Total: ${camel.length} columnas a renombrar.`);
      aviso(
        'TypeORM genera DROP+ADD para los renombrados, lo que BORRA los datos.\n     ' +
          'Estas columnas se renombran a mano con ALTER TABLE ... RENAME COLUMN.',
      );
    }

    // ---------------------------------------------------------------
    titulo('3. Valores que impedirían convertir a ENUM');

    if (existentes.includes('paquetes')) {
      const tiposAcceso = await dataSource.query(
        `SELECT tipoAcceso AS valor, COUNT(*) AS total FROM paquetes GROUP BY tipoAcceso`,
      ).catch(() => null);

      if (!tiposAcceso) {
        aviso('no se pudo leer paquetes.tipoAcceso (¿ya renombrada?)');
      } else {
        for (const t of tiposAcceso) {
          const valido = TIPOS_ACCESO_VALIDOS.includes(t.valor);
          console.log(
            `  tipoAcceso = ${String(t.valor).padEnd(15)} ${String(t.total).padStart(6)} ${valido ? '✓' : '⚠ FUERA DEL ENUM'}`,
          );
        }
      }

      const monedas = await dataSource.query(
        `SELECT moneda AS valor, COUNT(*) AS total FROM paquetes GROUP BY moneda`,
      );
      for (const m of monedas) {
        const valido = MONEDAS_VALIDAS.includes(m.valor);
        console.log(
          `  moneda     = ${String(m.valor).padEnd(15)} ${String(m.total).padStart(6)} ${valido ? '✓' : '⚠ FUERA DEL ENUM'}`,
        );
      }
    }

    // ---------------------------------------------------------------
    titulo('4. Longitud de imagenes.contenido (¿se puede acortar?)');

    if (existentes.includes('imagenes')) {
      const [largo] = await dataSource.query(
        `SELECT MAX(CHAR_LENGTH(contenido)) AS maximo,
                SUM(CHAR_LENGTH(contenido) > 2048) AS pasan_de_2048
           FROM imagenes`,
      );
      console.log(`  longitud máxima: ${largo.maximo ?? 0}`);
      console.log(`  filas > 2048:    ${largo.pasan_de_2048 ?? 0}`);

      if (Number(largo.pasan_de_2048 ?? 0) > 0) {
        aviso(
          'hay base64 histórico: NO acortes `contenido` a varchar(2048), se truncaría.',
        );
      } else {
        ok('se puede acortar a varchar(2048) sin pérdida');
      }
    }

    // ---------------------------------------------------------------
    titulo('5. queue_task_history.usuarioId (int apuntando a un uuid)');

    if (existentes.includes('queue_task_history')) {
      const valores = await dataSource.query(
        `SELECT usuarioId AS valor, COUNT(*) AS total
           FROM queue_task_history GROUP BY usuarioId LIMIT 20`,
      ).catch(() => null);

      if (!valores) {
        aviso('no se pudo leer la columna (¿ya renombrada?)');
      } else if (valores.every((v: any) => v.valor === null)) {
        ok('solo contiene NULL: se puede recrear como char(36) sin perder nada');
      } else {
        for (const v of valores) {
          console.log(`  usuarioId = ${v.valor} → ${v.total} filas`);
        }
        aviso(
          'contiene valores: decide si se descartan antes de cambiar el tipo.',
        );
      }
    }

    // ---------------------------------------------------------------
    titulo('6. Filas huérfanas (rompen índices y claves foráneas)');

    const huerfanos: [string, string][] = [
      [
        'imagenes.paquete_id',
        `SELECT COUNT(*) AS total FROM imagenes
          WHERE paquete_id IS NOT NULL
            AND paquete_id NOT IN (SELECT id FROM paquetes)`,
      ],
      [
        'imagenes.hotel_id',
        `SELECT COUNT(*) AS total FROM imagenes
          WHERE hotel_id IS NOT NULL
            AND hotel_id NOT IN (SELECT id FROM hoteles)`,
      ],
      [
        'destinos.paquete_id',
        `SELECT COUNT(*) AS total FROM destinos
          WHERE paquete_id NOT IN (SELECT id FROM paquetes)`,
      ],
      [
        'itinerario.paquete_id',
        `SELECT COUNT(*) AS total FROM itinerario
          WHERE paquete_id NOT IN (SELECT id FROM paquetes)`,
      ],
    ];

    for (const [etiqueta, sql] of huerfanos) {
      try {
        const [{ total }] = await dataSource.query(sql);
        if (Number(total) > 0) {
          aviso(`${etiqueta}: ${total} filas huérfanas (hay que limpiarlas)`);
        } else {
          ok(`${etiqueta}: sin huérfanos`);
        }
      } catch (error) {
        aviso(`${etiqueta}: no se pudo comprobar (${(error as Error).message})`);
      }
    }

    // ---------------------------------------------------------------
    titulo('7. Nombres REALES de las claves foráneas (úsalos en el ALTER)');

    const fks = await dataSource.query(
      `SELECT constraint_name AS nombre, table_name AS tabla,
              column_name AS columna, referenced_table_name AS referencia
         FROM information_schema.key_column_usage
        WHERE table_schema = ? AND referenced_table_name IS NOT NULL
        ORDER BY table_name, constraint_name`,
      [database],
    );

    for (const fk of fks) {
      console.log(
        `  ${fk.tabla}.${fk.columna} → ${fk.referencia}   [${fk.nombre}]`,
      );
    }
    console.log(`\n  Total: ${fks.length} claves foráneas.`);

    // ---------------------------------------------------------------
    titulo('8. Índices existentes (para no duplicar los del bloque E5)');

    const indices = await dataSource.query(
      `SELECT table_name AS tabla, index_name AS indice,
              GROUP_CONCAT(column_name ORDER BY seq_in_index) AS columnas,
              MAX(non_unique) AS no_unico
         FROM information_schema.statistics
        WHERE table_schema = ?
        GROUP BY table_name, index_name
        ORDER BY table_name, index_name`,
      [database],
    );

    for (const i of indices) {
      const tipo = Number(i.no_unico) === 0 ? 'UNIQUE' : 'INDEX';
      console.log(`  ${i.tabla.padEnd(30)} ${tipo.padEnd(7)} ${i.indice} (${i.columnas})`);
    }

    // ---------------------------------------------------------------
    titulo('9. Administradores existentes (lo necesita el seed, E7)');

    if (existentes.includes('usuarios')) {
      const [{ total }] = await dataSource.query(
        `SELECT COUNT(*) AS total FROM usuarios WHERE rol = 'admin'`,
      );
      console.log(`  usuarios con rol admin: ${total}`);

      if (Number(total) > 0) {
        aviso(
          'ya hay administrador: el seed no debe tocarlo. Cambiar su contraseña es la tarea A5, manual.',
        );
      }
    }

    titulo('Sondeos completados: nada se ha modificado');
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
