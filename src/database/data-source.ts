/**
 * DataSource para la CLI de TypeORM (migraciones).
 *
 * La aplicación NO usa este archivo: ella configura TypeORM desde
 * `AppModule` con `core/config`. Este existe porque `typeorm migration:*`
 * se ejecuta fuera de Nest y necesita su propia conexión.
 *
 * Ambos leen las mismas variables de entorno y el mismo parseo de TLS
 * (`db-ssl.util.ts`), así que no pueden divergir en cómo conectan.
 *
 * Uso:
 *   pnpm run migration:generate --name=NombreDeLaMigracion
 *   pnpm run migration:run
 *   pnpm run migration:revert
 *   pnpm run migration:show
 */

import 'reflect-metadata';
import * as dotenv from 'dotenv';
import { DataSource } from 'typeorm';
import { buildSslOptions } from './db-ssl.util';

import { Usuario } from '../entities/usuario.entity';
import { Paquete } from '../paquetes/entidades/paquete.entity';
import { Itinerario } from '../entities/itinerario.entity';
import { Hotel } from '../entities/hotel.entity';
import { Destino } from '../entities/destino.entity';
import { Imagen } from '../entities/imagen.entity';
import { Mayoristas } from '../entities/mayoristas.entity';
import { Contacto } from '../entities/contacto.entity';
import { GoogleResena } from '../resenas/entidades/google-resena.entity';
import { GoogleLugar } from '../resenas/entidades/google-lugar.entity';

dotenv.config({
  path: [`.env.${process.env.NODE_ENV || 'development'}`, '.env.local', '.env'],
});

function requerido(nombre: string): string {
  const valor = process.env[nombre]?.trim();

  if (!valor) {
    throw new Error(
      `❌ ${nombre} no está definida. La CLI de TypeORM necesita la misma configuración que la app (ver .env.example).`,
    );
  }

  return valor;
}

const sslOptions = buildSslOptions(process.env);

export const AppDataSource = new DataSource({
  type: (process.env.DB_TYPE as 'mysql') || 'mysql',
  host: requerido('DB_HOST'),
  port: parseInt(requerido('DB_PORT'), 10),
  username: requerido('DB_USERNAME'),
  password: process.env.DB_PASSWORD ?? '',
  database: requerido('DB_DATABASE'),

  entities: [
    Usuario,
    Paquete,
    Itinerario,
    Hotel,
    Destino,
    Imagen,
    Mayoristas,
    Contacto,
    GoogleResena,
    GoogleLugar,
  ],
  migrations: [__dirname + '/migrations/*{.ts,.js}'],

  // Nunca: el esquema se cambia con migraciones revisadas a mano.
  synchronize: false,
  migrationsRun: false,
  logging: process.env.DB_LOGGING === 'true',

  ssl: sslOptions,
  extra: sslOptions ? { ssl: sslOptions } : undefined,
});

// Un único export de DataSource: la CLI de TypeORM rechaza el archivo si
// encuentra más de uno (no añadir `export default`).
