import { BadRequestException, Logger } from '@nestjs/common';
import axios from 'axios';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

/**
 * Descarga de imágenes remotas con validación anti-SSRF.
 *
 * Antes se hacía `axios.get(url, { responseType: 'arraybuffer' })` directamente
 * sobre una URL que llega en el cuerpo de la petición (`imageDto.contenido`),
 * sin ninguna comprobación: cualquiera que pudiera crear un paquete era capaz
 * de hacer que el servidor pidiera una URL interna (por ejemplo el endpoint de
 * metadatos del proveedor de hosting) y, en algunos casos, de ver el resultado.
 */

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_REDIRECTS = 3;

/**
 * Hosts desde los que se acepta descargar. Cubre la API de fotos de Google
 * Places y los CDN a los que redirige.
 */
const HOSTS_PERMITIDOS: ReadonlySet<string> = new Set([
  'maps.googleapis.com',
  'places.googleapis.com',
  'maps.gstatic.com',
]);

/** Sufijos permitidos, para los CDN con subdominios variables (lh3, lh5, …). */
const SUFIJOS_PERMITIDOS: readonly string[] = [
  '.googleusercontent.com',
  '.ggpht.com',
  '.gstatic.com',
];

const logger = new Logger('SafeImageFetcher');

function hostPermitido(hostname: string): boolean {
  const host = hostname.toLowerCase();

  return (
    HOSTS_PERMITIDOS.has(host) ||
    SUFIJOS_PERMITIDOS.some((sufijo) => host.endsWith(sufijo))
  );
}

/**
 * Direcciones que nunca deben alcanzarse desde el servidor: loopback, redes
 * privadas, link-local (incluido 169.254.169.254, el endpoint de metadatos de
 * la mayoría de proveedores), CGNAT y rangos reservados.
 */
export function esDireccionPrivada(ip: string): boolean {
  const version = isIP(ip);

  if (version === 4) {
    const [a, b] = ip.split('.').map(Number);

    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local y metadatos
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
    if (a >= 224) return true; // multicast y reservados

    return false;
  }

  if (version === 6) {
    const host = ip.toLowerCase();

    if (host === '::' || host === '::1') return true;
    if (host.startsWith('fe80')) return true; // link-local
    if (/^f[cd]/.test(host)) return true; // unique local (fc00::/7)

    // IPv4 mapeada en IPv6 (::ffff:10.0.0.1)
    const mapeada = host.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapeada) return esDireccionPrivada(mapeada[1]);

    return false;
  }

  // Si no es una IP reconocible, se trata como no confiable.
  return true;
}

/**
 * Valida esquema, host y resolución DNS de una URL antes de pedirla.
 * Lanza `BadRequestException` si no supera alguna comprobación.
 */
export async function validarUrlRemota(rawUrl: string): Promise<URL> {
  let url: URL;

  try {
    url = new URL(rawUrl);
  } catch {
    throw new BadRequestException('La URL de la imagen no es válida');
  }

  if (url.protocol !== 'https:') {
    throw new BadRequestException(
      'La URL de la imagen debe usar HTTPS',
    );
  }

  if (!hostPermitido(url.hostname)) {
    logger.warn(`Host no permitido en descarga remota: ${url.hostname}`);
    throw new BadRequestException(
      `El dominio de la imagen no está permitido: ${url.hostname}`,
    );
  }

  // Aunque el host esté en la lista blanca, se comprueba a qué resuelve: así un
  // dominio permitido que apuntara a una IP interna tampoco pasa.
  const direcciones = await lookup(url.hostname, { all: true }).catch(() => {
    throw new BadRequestException(
      `No se pudo resolver el dominio de la imagen: ${url.hostname}`,
    );
  });

  const privada = direcciones.find(({ address }) => esDireccionPrivada(address));

  if (privada) {
    logger.warn(
      `Dominio ${url.hostname} resuelve a una dirección no pública (${privada.address})`,
    );
    throw new BadRequestException(
      'El dominio de la imagen resuelve a una dirección no permitida',
    );
  }

  return url;
}

export interface ImagenRemota {
  buffer: Buffer;
  contentType?: string;
}

/**
 * Descarga una imagen remota aplicando lista blanca de dominios, bloqueo de
 * direcciones internas, timeout y tope de tamaño.
 *
 * Nota: entre la resolución DNS y la conexión real existe una ventana de
 * rebinding que esta validación no cierra. La defensa efectiva frente a eso es
 * la lista blanca de dominios, que es deliberadamente estrecha.
 */
export async function descargarImagenRemota(
  rawUrl: string,
): Promise<ImagenRemota> {
  const url = await validarUrlRemota(rawUrl);

  const response = await axios.get(url.toString(), {
    responseType: 'arraybuffer',
    timeout: TIMEOUT_MS,
    maxContentLength: MAX_BYTES,
    maxBodyLength: MAX_BYTES,
    // La API de fotos de Google Places responde con un 302 hacia su CDN, así
    // que hay que seguir redirecciones; cada salto se vuelve a validar.
    maxRedirects: MAX_REDIRECTS,
    beforeRedirect: (options) => {
      if (!options.hostname || !hostPermitido(options.hostname)) {
        throw new BadRequestException(
          `Redirección a un dominio no permitido: ${options.hostname}`,
        );
      }
    },
  });

  const buffer = Buffer.from(response.data);

  if (buffer.length > MAX_BYTES) {
    throw new BadRequestException('La imagen remota excede el tamaño máximo');
  }

  const contentType = response.headers['content-type'] as string | undefined;

  if (contentType && !contentType.startsWith('image/')) {
    throw new BadRequestException(
      `La URL no devolvió una imagen (content-type: ${contentType})`,
    );
  }

  return { buffer, contentType };
}
