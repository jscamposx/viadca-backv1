/* eslint-disable @typescript-eslint/require-await --
 * El limitador recibe `() => Promise<T>`, y buena parte de estas pruebas pasan
 * tareas cuyo cuerpo es síncrono a propósito: `async () => 3` es la forma más
 * corta de fabricar una, y exigirle un `await` que no necesita solo enturbiaría
 * lo que cada prueba mide. */
import { Limitador } from '../src/common/concurrency/limitador';

/**
 * Pruebas del limitador de concurrencia.
 *
 * Sustituye al `RequestQueueService`, así que lo importante no es que «funcione»
 * sino que **no se bloquee nunca**: un limitador que se queda sin huecos deja la
 * aplicación muda sin que nada lo avise, y eso no se nota hasta producción.
 */
describe('Limitador', () => {
  /** Una promesa que se resuelve cuando nosotros queramos. */
  function diferida<T = void>() {
    let resolver!: (v: T) => void;
    let rechazar!: (e: unknown) => void;
    const promesa = new Promise<T>((res, rej) => {
      resolver = res;
      rechazar = rej;
    });
    return { promesa, resolver, rechazar };
  }

  describe('construcción', () => {
    it.each([0, -1, 1.5, NaN])('rechaza un máximo de %p', (max) => {
      expect(() => new Limitador(max)).toThrow(/entero de 1 o más/);
    });

    it('acepta 1', () => {
      expect(() => new Limitador(1)).not.toThrow();
    });
  });

  describe('el límite se respeta', () => {
    it('no deja correr más de las permitidas a la vez', async () => {
      const limitador = new Limitador(2);
      const puertas = [diferida(), diferida(), diferida(), diferida()];
      let simultaneas = 0;
      let maximoVisto = 0;

      const tareas = puertas.map((puerta) =>
        limitador.ejecutar(async () => {
          simultaneas += 1;
          maximoVisto = Math.max(maximoVisto, simultaneas);
          await puerta.promesa;
          simultaneas -= 1;
        }),
      );

      // Dar vueltas al bucle de eventos para que arranque lo que pueda arrancar.
      await Promise.resolve();
      await Promise.resolve();

      expect(limitador.activas).toBe(2);
      expect(limitador.enEspera).toBe(2);

      puertas.forEach((p) => p.resolver());
      await Promise.all(tareas);

      expect(maximoVisto).toBe(2);
    });

    it('con máximo 1 las tareas van en serie y en orden de llegada', async () => {
      const limitador = new Limitador(1);
      const orden: number[] = [];

      await Promise.all(
        [1, 2, 3, 4].map((n) =>
          limitador.ejecutar(async () => {
            orden.push(n);
          }),
        ),
      );

      expect(orden).toEqual([1, 2, 3, 4]);
    });
  });

  describe('no se bloquea: esto es lo que de verdad importa', () => {
    it('una tarea que falla libera su hueco', async () => {
      const limitador = new Limitador(1);

      await expect(
        limitador.ejecutar(async () => {
          throw new Error('revienta');
        }),
      ).rejects.toThrow('revienta');

      expect(limitador.activas).toBe(0);

      // Y el limitador sigue sirviendo.
      await expect(limitador.ejecutar(async () => 'ok')).resolves.toBe('ok');
    });

    it('muchas tareas fallando no lo dejan sin huecos', async () => {
      const limitador = new Limitador(2);

      const intentos = Array.from({ length: 20 }, (_, i) =>
        limitador
          .ejecutar(async () => {
            if (i % 2 === 0) throw new Error(`falla ${i}`);
            return i;
          })
          .catch(() => 'capturado'),
      );

      await Promise.all(intentos);

      expect(limitador.activas).toBe(0);
      expect(limitador.enEspera).toBe(0);
      await expect(limitador.ejecutar(async () => 'sigue vivo')).resolves.toBe(
        'sigue vivo',
      );
    });

    it('queda limpio tras una tanda normal', async () => {
      const limitador = new Limitador(3);

      await Promise.all(
        Array.from({ length: 50 }, (_, i) => limitador.ejecutar(async () => i)),
      );

      expect(limitador.activas).toBe(0);
      expect(limitador.enEspera).toBe(0);
    });
  });

  describe('el resultado pasa tal cual', () => {
    it('devuelve lo que devuelve la tarea', async () => {
      const limitador = new Limitador(2);
      const objeto = { a: 1 };

      await expect(limitador.ejecutar(async () => objeto)).resolves.toBe(
        objeto,
      );
      await expect(limitador.ejecutar(async () => null)).resolves.toBeNull();
      await expect(limitador.ejecutar(async () => 0)).resolves.toBe(0);
    });

    it('propaga el error original, sin envolverlo', async () => {
      const limitador = new Limitador(2);
      const error = new TypeError('el mío');

      await expect(
        limitador.ejecutar(async () => {
          throw error;
        }),
      ).rejects.toBe(error);
    });
  });

  /**
   * El patrón con el que se usa en `CloudinaryService`: el método que sube
   * varias imágenes **no** toma hueco, solo abanica sobre el que sube una, que
   * sí lo toma. Anidarlos bloquearía el proceso, y es un error fácil de
   * cometer «arreglando» el código, así que las dos mitades están pinchadas
   * aquí: la buena pasa, la mala se queda colgada.
   */
  describe('abanico sobre la operación de una sola unidad', () => {
    it('una tanda mayor que el tope termina y nunca pasa del tope', async () => {
      const limitador = new Limitador(3);
      let simultaneas = 0;
      let maximoVisto = 0;

      const subirUna = (n: number) =>
        limitador.ejecutar(async () => {
          simultaneas += 1;
          maximoVisto = Math.max(maximoVisto, simultaneas);
          await new Promise((r) => setImmediate(r));
          simultaneas -= 1;
          return n;
        });

      // Diez, como el máximo de `FilesInterceptor('files', 10)`.
      const subirVarias = (cuantas: number) =>
        Promise.all(Array.from({ length: cuantas }, (_, i) => subirUna(i)));

      await expect(subirVarias(10)).resolves.toEqual([
        0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
      ]);
      expect(maximoVisto).toBe(3);
      expect(limitador.activas).toBe(0);
      expect(limitador.enEspera).toBe(0);
    });

    /**
     * Esta prueba corrigió lo que yo había escrito antes. Daba por hecho que
     * anidar bloqueaba siempre, y es falso: una sola tanda anidada con tope
     * tres termina, porque retiene un hueco y le quedan dos, y sus hijas pasan
     * de una en una. El bloqueo necesita que **todos** los huecos estén en
     * manos de tandas, y entonces ninguna hija puede entrar jamás. Tres
     * administradores subiendo a la vez con tope tres es justo ese caso, así
     * que el riesgo es real aunque no fuera el que yo describí.
     */
    it('anidar bloquea cuando las tandas ocupan todos los huecos', async () => {
      const limitador = new Limitador(3);

      const subirUna = () => limitador.ejecutar(async () => 'ok');

      // El error: la tanda toma hueco y, desde dentro, pide más.
      const subirVariasMal = () =>
        limitador.ejecutar(() => Promise.all([subirUna(), subirUna()]));

      const centinela = Symbol('siguen colgadas');
      const resultado = await Promise.race([
        Promise.all([subirVariasMal(), subirVariasMal(), subirVariasMal()]),
        new Promise((r) => setTimeout(() => r(centinela), 50)),
      ]);

      expect(resultado).toBe(centinela);
      // Y queda muerto: los tres huecos no vuelven nunca.
      expect(limitador.activas).toBe(3);
      expect(limitador.enEspera).toBe(6);
    });
  });
});
