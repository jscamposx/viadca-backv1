/**
 * Seed del usuario administrador.
 *
 * Reemplaza al antiguo `createMainAdmin()` que se ejecutaba en el
 * `onModuleInit` de `UsuariosService` con credenciales fijas en el código.
 *
 * Diferencias con aquel comportamiento:
 *  - No corre en el arranque de la aplicación; es un paso explícito del deploy.
 *  - Las credenciales vienen del entorno; no hay contraseña por defecto.
 *  - Es idempotente y NO toca a un administrador que ya exista.
 *
 * Uso:  pnpm run seed:admin
 */

import 'reflect-metadata';
import * as dotenv from 'dotenv';
import * as bcrypt from 'bcrypt';
import { DataSource } from 'typeorm';
import { Usuario, UsuarioRol } from '../../entities/usuario.entity';
import { buildSslOptions } from '../db-ssl.util';

dotenv.config({
  path: [`.env.${process.env.NODE_ENV || 'development'}`, '.env.local', '.env'],
});

const SALT_ROUNDS = 12;
const MIN_PASSWORD_LENGTH = 12;

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(
      `❌ ${name} no está definida. El seed no crea credenciales por defecto.`,
    );
  }

  return value;
}

async function main(): Promise<void> {
  const usuario = requireEnv('ADMIN_SEED_USER');
  const correo = requireEnv('ADMIN_SEED_EMAIL');
  const contrasena = requireEnv('ADMIN_SEED_PASSWORD');

  if (contrasena.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `❌ ADMIN_SEED_PASSWORD debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`,
    );
  }

  const sslOptions = buildSslOptions(process.env);

  const dataSource = new DataSource({
    type: (process.env.DB_TYPE as 'mysql') || 'mysql',
    host: requireEnv('DB_HOST'),
    port: parseInt(requireEnv('DB_PORT'), 10),
    username: requireEnv('DB_USERNAME'),
    password: process.env.DB_PASSWORD ?? '',
    database: requireEnv('DB_DATABASE'),
    entities: [Usuario],
    synchronize: false,
    logging: false,
    ssl: sslOptions,
    extra: sslOptions ? { ssl: sslOptions } : undefined,
  });

  await dataSource.initialize();

  try {
    const repository = dataSource.getRepository(Usuario);

    // Idempotencia: si ya hay un administrador, no se escribe nada.
    // Cambiar la contraseña de un admin en uso es una acción manual y
    // deliberada, nunca un efecto secundario de un deploy.
    const adminExistente = await repository.findOne({
      where: { rol: UsuarioRol.ADMIN },
    });

    if (adminExistente) {
      console.log(
        `ℹ️  Ya existe un administrador ("${adminExistente.usuario}"). El seed no modifica nada.`,
      );
      return;
    }

    const hashedPassword = await bcrypt.hash(contrasena, SALT_ROUNDS);

    const admin = repository.create({
      usuario,
      correo,
      contrasena: hashedPassword,
      rol: UsuarioRol.ADMIN,
      activo: true,
      email_verificado: true,
      nombre_completo: process.env.ADMIN_SEED_NAME?.trim() || 'Administrador',
    });

    await repository.save(admin);

    // Se registra el identificador, nunca la contraseña.
    console.log(`✅ Administrador creado: "${usuario}" <${correo}>`);
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
