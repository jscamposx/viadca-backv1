import { ContactoService } from '../src/contacto/application/contacto.service';
import {
  CONTACTO_VACIO,
  ContactoRepositoryPort,
  DatosContacto,
} from '../src/contacto/domain/datos-contacto';
import { CachePort } from '../src/shared/ports/cache.port';

/**
 * Estas pruebas son el argumento a favor de las cuatro capas.
 *
 * El servicio anterior inyectaba `Repository<Contacto>` y `CACHE_MANAGER`, así
 * que probarlo pedía o una base de datos o un mock de la API de TypeORM
 * (`findOne`, `create`, `merge`, `save`). Contra los puertos, el doble son
 * treinta líneas y expresa exactamente lo que el caso de uso necesita.
 */

class RepositorioEnMemoria extends ContactoRepositoryPort {
  guardados = 0;

  constructor(private fila: DatosContacto | null = null) {
    super();
  }

  obtener(): Promise<DatosContacto | null> {
    return Promise.resolve(this.fila);
  }

  guardar(datos: DatosContacto): Promise<DatosContacto> {
    this.guardados += 1;
    this.fila = { ...datos };
    return Promise.resolve(this.fila);
  }
}

class CacheEnMemoria extends CachePort {
  private datos = new Map<string, unknown>();
  eliminaciones: string[] = [];

  obtener<T>(clave: string): Promise<T | undefined> {
    return Promise.resolve(this.datos.get(clave) as T | undefined);
  }

  guardar<T>(clave: string, valor: T): Promise<void> {
    this.datos.set(clave, valor);
    return Promise.resolve();
  }

  eliminar(clave: string): Promise<void> {
    this.eliminaciones.push(clave);
    this.datos.delete(clave);
    return Promise.resolve();
  }
}

const LLENO: DatosContacto = {
  telefono: '555',
  email: 'hola@viadca.test',
  whatsapp: '666',
  direccion: 'Calle 1',
  horario: 'L-V',
  facebook: 'fb',
  instagram: 'ig',
  tiktok: 'tt',
  youtube: 'yt',
};

describe('ContactoService', () => {
  let repo: RepositorioEnMemoria;
  let cache: CacheEnMemoria;
  let service: ContactoService;

  const crear = (fila: DatosContacto | null = null) => {
    repo = new RepositorioEnMemoria(fila);
    cache = new CacheEnMemoria();
    service = new ContactoService(repo, cache);
  };

  describe('get', () => {
    it('devuelve todos los campos a null cuando no hay fila', async () => {
      crear(null);

      // Importa porque el frontend espera las nueve claves presentes, no un
      // objeto vacío ni un 404.
      await expect(service.get()).resolves.toEqual(CONTACTO_VACIO);
    });

    it('sirve de la caché sin volver al repositorio', async () => {
      crear(LLENO);

      await service.get();
      const espia = jest.spyOn(repo, 'obtener');
      await service.get();

      expect(espia).not.toHaveBeenCalled();
    });
  });

  describe('set (POST: reemplaza)', () => {
    it('pone a null lo que no venga en el DTO', async () => {
      crear(LLENO);

      const resultado = await service.set({ telefono: '999' });

      expect(resultado.telefono).toBe('999');
      expect(resultado.email).toBeNull();
      expect(resultado.facebook).toBeNull();
    });
  });

  describe('update (PATCH: fusiona)', () => {
    it('conserva lo que no venga en el DTO', async () => {
      crear(LLENO);

      const resultado = await service.update({ telefono: '999' });

      expect(resultado.telefono).toBe('999');
      expect(resultado.email).toBe('hola@viadca.test');
      expect(resultado.facebook).toBe('fb');
    });

    it('funciona sobre una instalación sin fila previa', async () => {
      crear(null);

      // Antes esto dependía de `getOrCreateSingleton`; si se perdiera, un PATCH
      // en una instalación nueva fallaría.
      await expect(
        service.update({ email: 'a@b.test' }),
      ).resolves.toMatchObject({ email: 'a@b.test', telefono: null });
    });
  });

  describe('clear', () => {
    it('deja los nueve campos a null', async () => {
      crear(LLENO);

      await service.clear();

      await expect(repo.obtener()).resolves.toEqual(CONTACTO_VACIO);
    });
  });

  describe('invalidación de caché', () => {
    // El teléfono esperado va por caso: `clear` lo deja a null, que es
    // justamente su trabajo. Lo que se comprueba igual en los tres es que la
    // siguiente lectura ve el estado nuevo y no el cacheado.
    it.each([
      ['set', () => service.set({ telefono: '1' }), '1'],
      ['update', () => service.update({ telefono: '1' }), '1'],
      ['clear', () => service.clear(), null],
    ])(
      '%s invalida la entrada cacheada',
      async (_nombre, accion, telefonoEsperado) => {
        crear(LLENO);
        await service.get(); // deja la caché poblada

        await accion();

        expect(cache.eliminaciones).toContain('contacto');
        await expect(service.get()).resolves.toMatchObject({
          telefono: telefonoEsperado,
        });
      },
    );

    it('invalida DESPUÉS de guardar, no antes', async () => {
      crear(LLENO);
      const orden: string[] = [];
      jest.spyOn(repo, 'guardar').mockImplementation((datos) => {
        orden.push('guardar');
        return Promise.resolve(datos);
      });
      jest.spyOn(cache, 'eliminar').mockImplementation(() => {
        orden.push('eliminar');
        return Promise.resolve();
      });

      await service.set({ telefono: '1' });

      // Al revés, una lectura concurrente podría repoblar la caché con los
      // datos viejos en la ventana entre el borrado y el guardado.
      expect(orden).toEqual(['guardar', 'eliminar']);
    });
  });
});
