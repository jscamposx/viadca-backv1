import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { CreaResenasGoogle1797964795612 } from '../src/database/migrations/1797964795612-CreaResenasGoogle';
import { GoogleLugar } from '../src/resenas/entidades/google-lugar.entity';
import { GoogleResena } from '../src/resenas/entidades/google-resena.entity';
import { TypeormResenasRepository } from '../src/resenas/infrastructure/typeorm-resenas.repository';
import {
  DATOS,
  Fila,
  idDe,
  MysqlFalso,
  PLACE,
  resena,
  SOLO_ESTRELLAS,
} from './resenas.dobles';

/**
 * Que el upsert no duplique lo decide MySQL, y aquí no hay MySQL. Lo que sí se
 * puede fijar es que le llegue la orden correcta: TypeORM es el de verdad, y solo
 * se sustituye el driver `mysql2` para leer el SQL que recibe.
 *
 * Dos condiciones hacen falta para que no haya duplicados, y cada una tiene su
 * prueba: un `INSERT … ON DUPLICATE KEY UPDATE`, y un `UNIQUE` sobre `resena_id`.
 */

const DE_CONTROL = ['id', 'creado_en', 'actualizado_en', 'eliminado_en'];

describe('TypeormResenasRepository: lo que le llega a MySQL', () => {
  let mysql: MysqlFalso;
  let dataSource: DataSource;
  let repositorio: TypeormResenasRepository;

  beforeEach(async () => {
    mysql = new MysqlFalso();
    dataSource = await new DataSource({
      ...mysql.opciones,
      entities: [GoogleResena, GoogleLugar],
    }).initialize();
    repositorio = new TypeormResenasRepository(
      dataSource.getRepository(GoogleResena),
      dataSource.getRepository(GoogleLugar),
    );
    mysql.consultas = [];
  });

  afterEach(() => dataSource.destroy());

  const inserciones = () =>
    mysql.consultas.filter((c) => c.sql.startsWith('INSERT'));

  /** Las columnas que cambian cuando la fila ya existía. */
  const columnasQueActualiza = (sql: string) =>
    [
      ...(sql.split('ON DUPLICATE KEY UPDATE')[1] ?? '').matchAll(
        /`(\w+)` = VALUES\(`\1`\)/g,
      ),
    ].map(([, columna]) => columna);

  const columnasDe = (entidad: typeof GoogleResena | typeof GoogleLugar) =>
    dataSource.getMetadata(entidad).columns.map((c) => c.databaseName);

  /**
   * La fila que se acaba de insertar, como la devolvería un `SELECT`: cada valor
   * en la columna en la que se guardó, y los booleanos en 0/1.
   */
  function filaInsertada(alias: string): Fila {
    const [{ sql, parametros }] = inserciones();
    const [, columnas, valores] = sql.match(/\((.+?)\) VALUES \((.+?)\)/)!;
    const pendientes = [...parametros];
    const marcadores = valores.split(', ');

    return Object.fromEntries(
      columnas.split(', ').map((columna, i) => {
        const valor = marcadores[i] === '?' ? pendientes.shift() : null;
        return [
          `${alias}_${columna.replaceAll('`', '')}`,
          typeof valor === 'boolean' ? Number(valor) : valor,
        ];
      }),
    );
  }

  describe('upsert de reseñas', () => {
    it('inserta todas de una vez y, si ya estaban, les actualiza todos los datos', async () => {
      await repositorio.upsertResenas([resena(1), resena(2), resena(3)]);

      expect(inserciones()).toHaveLength(1);

      const [{ sql, parametros }] = inserciones();
      expect(parametros).toEqual(
        expect.arrayContaining([idDe(1), idDe(2), idDe(3)]),
      );
      // Se compara con la entidad: una columna nueva que se olvide en el
      // repositorio pone esto rojo.
      expect(columnasQueActualiza(sql).sort()).toEqual(
        columnasDe(GoogleResena)
          .filter((columna) => !DE_CONTROL.includes(columna))
          .sort(),
      );
    });

    it('no toca `eliminado_en`: una reseña oculta no reaparece', async () => {
      await repositorio.upsertResenas([resena(1)]);

      expect(columnasQueActualiza(inserciones()[0].sql)).not.toContain(
        'eliminado_en',
      );
    });

    it('distingue las nuevas de las actualizadas, contando las ocultas', async () => {
      mysql.cuenta = 1;

      await expect(
        repositorio.upsertResenas([resena(1), resena(2), resena(3)]),
      ).resolves.toEqual({ nuevas: 2, actualizadas: 1 });

      const cuenta = mysql.consultas.find((c) => c.sql.includes('COUNT('))!;
      expect(cuenta.parametros).toEqual([idDe(1), idDe(2), idDe(3)]);
      expect(cuenta.sql).not.toContain('eliminado_en');
    });

    it('sin reseñas no manda un `INSERT` vacío, que es SQL inválido', async () => {
      await expect(repositorio.upsertResenas([])).resolves.toEqual({
        nuevas: 0,
        actualizadas: 0,
      });
      expect(mysql.consultas).toEqual([]);
    });
  });

  describe('listado', () => {
    it('pide las visibles del lugar, de la más nueva a la más antigua', async () => {
      mysql.cuenta = 57;

      const { total } = await repositorio.listarResenas(PLACE, 20, 10);

      expect(total).toBe(57);
      expect(mysql.consultas[0].sql).toMatch(
        /ORDER BY `GoogleResena`.`publicado_en` DESC, `GoogleResena`.`resena_id` ASC LIMIT 10 OFFSET 20$/,
      );
      // La página y el total son dos consultas, y tienen que contar lo mismo.
      expect(mysql.consultas).toHaveLength(2);
      for (const { sql, parametros } of mysql.consultas) {
        expect(sql).toContain('`place_id` = ?');
        expect(parametros).toEqual([PLACE]);
        expect(sql).toContain('`eliminado_en` IS NULL');
      }
    });

    it.each([
      ['con todos los datos', resena(1)],
      ['de solo estrellas', SOLO_ESTRELLAS],
    ])('devuelve una reseña %s tal como se guardó', async (_caso, original) => {
      await repositorio.upsertResenas([original]);
      const fila = filaInsertada('GoogleResena');

      // Aparte, porque cruzarlos al guardar y también al leer no se notaría.
      expect(fila).toMatchObject({
        GoogleResena_texto: original.texto,
        GoogleResena_texto_original: original.textoOriginal,
      });

      mysql.filas = [fila];
      const { resenas } = await repositorio.listarResenas(PLACE, 0, 10);

      expect(resenas).toEqual([original]);
    });
  });

  describe('resumen', () => {
    it('se reescribe en su única fila, y si estaba borrado vuelve', async () => {
      await repositorio.guardarResumen({
        ...DATOS,
        sincronizadoEn: new Date(),
      });

      expect(columnasQueActualiza(inserciones()[0].sql).sort()).toEqual(
        columnasDe(GoogleLugar)
          .filter((c) => c === 'eliminado_en' || !DE_CONTROL.includes(c))
          .sort(),
      );
    });

    // MySQL devuelve los `decimal` en cadena, y una media que falta no es un 0.
    it.each([4.6, 5, null])(
      'una media de %p se lee tal como se guardó',
      async (calificacionMedia) => {
        const original = {
          ...DATOS,
          calificacionMedia,
          sincronizadoEn: new Date(),
        };

        await repositorio.guardarResumen(original);
        mysql.filas = [filaInsertada('GoogleLugar')];

        await expect(repositorio.obtenerResumen(PLACE)).resolves.toEqual(
          original,
        );
        expect(mysql.consultas.at(-1)?.parametros).toEqual([PLACE]);
      },
    );
  });

  describe('la migración', () => {
    async function sentencias(metodo: 'up' | 'down'): Promise<string[]> {
      const recibidas: string[] = [];
      await new CreaResenasGoogle1797964795612()[metodo]({
        query: (sql: string) => Promise.resolve(recibidas.push(sql)),
      } as never);

      return recibidas;
    }

    /** De cada `CREATE TABLE`, sus columnas e índices, sin orden ni comillas. */
    const tablas = (creaciones: string[]) =>
      Object.fromEntries(
        creaciones.map((sql) => {
          const [, tabla, piezas, opciones] = sql
            .replace(/["']/g, '')
            .replace(/\s+/g, ' ')
            .match(/CREATE TABLE `(\w+)` \( ?(.+?) ?\) (ENGINE.+?) ?$/)!;

          return [tabla, { piezas: piezas.split(', ').sort(), opciones }];
        }),
      );

    it('crea las tablas que TypeORM espera por las entidades', async () => {
      const { upQueries } = await dataSource.driver.createSchemaBuilder().log();
      const esperadas = tablas(upQueries.map(({ query }) => query));

      // Lo único que una entidad no dice: sin esto, los emojis fallarían en una
      // base que no fuera `utf8mb4`.
      for (const tabla of Object.values(esperadas)) {
        tabla.opciones += ' DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
      }

      expect(tablas(await sentencias('up'))).toEqual(esperadas);
    });

    it.each([
      ['google_resenas', 'resena_id'],
      ['google_lugares', 'place_id'],
    ])(
      'pone en %s el `UNIQUE` sin el que el upsert insertaría siempre',
      async (tabla, columna) => {
        expect(tablas(await sentencias('up'))[tabla].piezas).toContain(
          `UNIQUE INDEX \`UQ_${tabla}_${columna}\` (\`${columna}\`)`,
        );
      },
    );

    it('al revertirla borra las dos tablas', async () => {
      expect((await sentencias('down')).sort()).toEqual([
        'DROP TABLE `google_lugares`',
        'DROP TABLE `google_resenas`',
      ]);
    });
  });
});
