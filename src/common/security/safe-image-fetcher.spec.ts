import { esDireccionPrivada, validarUrlRemota } from './safe-image-fetcher';

describe('esDireccionPrivada', () => {
  it.each([
    ['169.254.169.254', true], // endpoint de metadatos del proveedor
    ['127.0.0.1', true],
    ['10.1.2.3', true],
    ['172.16.0.1', true],
    ['172.31.255.255', true],
    ['192.168.1.1', true],
    ['100.64.0.1', true], // CGNAT
    ['0.0.0.0', true],
    ['224.0.0.1', true], // multicast
    ['::1', true],
    ['fd00::1', true], // unique local
    ['fe80::1', true], // link-local
    ['::ffff:10.0.0.1', true], // IPv4 mapeada
    ['8.8.8.8', false],
    ['142.250.185.78', false],
    ['172.32.0.1', false], // justo fuera de 172.16/12
  ])('clasifica %s como privada=%s', (ip, esperado) => {
    expect(esDireccionPrivada(ip as string)).toBe(esperado);
  });

  it('trata como no confiable lo que no es una IP', () => {
    expect(esDireccionPrivada('no-es-una-ip')).toBe(true);
  });
});

describe('validarUrlRemota', () => {
  // Estos casos se rechazan antes de cualquier resolución DNS, así que la
  // prueba no depende de la red.
  it.each([
    ['http://maps.googleapis.com/foto', 'HTTPS'],
    ['https://evil.com/foto', 'dominio no permitido'],
    ['https://maps.googleapis.com.evil.com/foto', 'sufijo engañoso'],
    ['https://169.254.169.254/latest/meta-data/', 'IP de metadatos'],
    ['file:///etc/passwd', 'esquema file'],
    ['no-es-una-url', 'URL inválida'],
  ])('rechaza %s (%s)', async (url) => {
    await expect(validarUrlRemota(url as string)).rejects.toThrow();
  });
});
