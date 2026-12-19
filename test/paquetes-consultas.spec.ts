import { NotFoundException } from '@nestjs/common';
import { PaquetesConsultasService } from '../src/paquetes/application/paquetes-consultas.service';

/**
 * Esta prueba existe por un casi-error concreto, no por cobertura.
 *
 * `PaquetesService` hereda de `SoftDeleteService`, que trae un `findOne` propio
 * devolviendo `T | null`. El `findOne` del servicio de paquetes era un
 * **override** que, en vez de devolver null, lanza 404.
 *
 * Al partir el servicio y llevarse ese override, las llamadas pasaron a
 * resolverse contra el del padre: mismo nombre, misma firma de llamada, y un
 * paquete inexistente habría empezado a devolver `null` en vez de 404. Lo cazó
 * el compilador de milagro, porque el `null` rompía un tipo más abajo; si la
 * llamada hubiera sido a un campo opcional, habría pasado sin más.
 *
 * Así que queda fijado: si alguien vuelve a apuntar estas llamadas al `findOne`
 * heredado, esta prueba falla y le obliga a mirar.
 */
describe('PaquetesConsultasService.findOne', () => {
  function servicio(resultado: unknown) {
    const repo = { findOne: jest.fn().mockResolvedValue(resultado) };
    return new PaquetesConsultasService(repo as never);
  }

  it('lanza 404 cuando el paquete no existe, en vez de devolver null', async () => {
    const consultas = servicio(null);

    await expect(consultas.findOne('no-existe')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('el 404 nombra el id, que es el mensaje que ya se devolvía', async () => {
    const consultas = servicio(null);

    await expect(consultas.findOne('abc-123')).rejects.toThrow(/abc-123/);
  });

  it('devuelve el paquete cuando existe', async () => {
    const paquete = { id: 'abc-123', titulo: 'Cancún' };
    const consultas = servicio(paquete);

    await expect(consultas.findOne('abc-123')).resolves.toBe(paquete);
  });

  it('nunca resuelve a null: ese es justo el comportamiento del padre', async () => {
    const consultas = servicio(null);

    const resultado = await consultas.findOne('x').catch(() => 'lanzó');

    expect(resultado).toBe('lanzó');
  });
});
