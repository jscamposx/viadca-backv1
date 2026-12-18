/**
 * Parseo de la configuración TLS/SSL de la base de datos.
 *
 * Vive aquí, y no dentro de `AppModule`, porque lo necesitan tanto la app como
 * los scripts que se ejecutan fuera de Nest (seeds y, más adelante, el
 * `DataSource` de las migraciones).
 */

export interface DbSslOptions {
  ca?: string;
  rejectUnauthorized: boolean;
}

/**
 * Cuenta los delimitadores PEM. Un bundle puede traer varios certificados,
 * así que cada "-----BEGIN ... CERTIFICATE-----" debe tener su "-----END ...-----".
 */
export function countPemMarkers(pem: string, marker: 'BEGIN' | 'END'): number {
  return (
    pem.match(new RegExp(`-----${marker} [A-Z ]*CERTIFICATE-----`, 'g')) ?? []
  ).length;
}

/**
 * El certificado CA viaja dentro de la variable DB_SSL_CA (no se lee de disco).
 * Acepta: PEM multilínea, PEM en una sola línea con \n escapados, o el PEM en base64.
 */
export function parseSslCa(value?: string): string | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;

  const pem = raw.includes('-----BEGIN')
    ? raw.replace(/\\n/g, '\n')
    : Buffer.from(raw, 'base64').toString('utf8');

  const begins = countPemMarkers(pem, 'BEGIN');
  const ends = countPemMarkers(pem, 'END');

  if (begins === 0 && ends === 0) {
    throw new Error(
      '❌ DB_SSL_CA no contiene un certificado PEM (ni texto PEM ni PEM en base64). Pega el contenido completo del archivo .pem.',
    );
  }

  // Pegado incompleto: falta el cierre o el encabezado de algún bloque.
  if (begins !== ends) {
    throw new Error(
      `❌ DB_SSL_CA está incompleto: ${begins} línea(s) "-----BEGIN CERTIFICATE-----" y ${ends} "-----END CERTIFICATE-----". Copia el .pem completo, incluidas ambas líneas de cada certificado.`,
    );
  }

  // El cierre debe ir después de la apertura.
  if (pem.lastIndexOf('-----END') < pem.indexOf('-----BEGIN')) {
    throw new Error(
      '❌ DB_SSL_CA tiene los delimitadores PEM en orden inválido: "-----END CERTIFICATE-----" aparece antes de "-----BEGIN CERTIFICATE-----".',
    );
  }

  return pem;
}

/**
 * Devuelve las opciones TLS a pasar al driver, o `undefined` si TLS está apagado.
 * Basta con subir el CA para que TLS quede activo; DB_SSL=true sigue funcionando.
 */
export function buildSslOptions(env: {
  DB_SSL?: string;
  DB_SSL_CA?: string;
  DB_SSL_REJECT_UNAUTHORIZED?: string;
}): DbSslOptions | undefined {
  const ca = parseSslCa(env.DB_SSL_CA);
  const enabled = env.DB_SSL === 'true' || Boolean(ca);

  if (!enabled) return undefined;

  const rejectUnauthorizedEnv = env.DB_SSL_REJECT_UNAUTHORIZED;
  const rejectUnauthorized =
    rejectUnauthorizedEnv !== undefined && rejectUnauthorizedEnv !== ''
      ? rejectUnauthorizedEnv === 'true'
      : Boolean(ca);

  return {
    ...(ca ? { ca } : {}),
    rejectUnauthorized,
  };
}
