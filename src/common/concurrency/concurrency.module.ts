import { Global, Module } from '@nestjs/common';
import { Limitador } from './limitador';

/**
 * Los límites de concurrencia de las tareas pesadas, en un solo sitio.
 *
 * Se inyectan por token en vez de que cada servicio haga su propio
 * `new Limitador(n)`. El motivo no es el desacoplamiento: es que los números
 * se puedan leer juntos. Repartidos por tres archivos, nadie vuelve a saber
 * cuánta carga simultánea admite el proceso sin ir a buscarlos.
 */

export const LIMITADOR_EXPORTACIONES = 'LIMITADOR_EXPORTACIONES';
export const LIMITADOR_IMAGENES = 'LIMITADOR_IMAGENES';

/**
 * Exportaciones de Excel y PDF.
 *
 * **Lo que este tope hace y lo que no.** Construir un libro de ExcelJS o un
 * PDF de pdfkit es trabajo de CPU en el único hilo de Node: dos exportaciones
 * a la vez no corren en paralelo, se turnan en los `await`. Así que el tope no
 * sirve para repartir CPU, sino para acotar la memoria —cada exportación
 * mantiene su buffer entero en RAM— y para que un pico quede en cola en vez de
 * amontonar veinte libros a medio construir.
 *
 * Que una exportación no bloquee el `login` mientras corre exigiría sacarla a
 * un `worker_thread`, y eso no entra en esta fase. Conviene no vender el tope
 * como algo que no es.
 */
export const MAXIMO_EXPORTACIONES_SIMULTANEAS = 2;

/**
 * Subidas y borrados en Cloudinary.
 *
 * Tres, el mismo número que tenía `maxConcurrency` en el `RequestQueueService`
 * que esto sustituye. Es deliberado: las subidas de imágenes son el único
 * trabajo pesado que la cola sí frenaba de verdad —iban por `POST`, y el
 * interceptor solo encolaba métodos mutadores—, así que conservar el número
 * evita cambiar el comportamiento de producción en el mismo paso en que se
 * cambia el mecanismo.
 */
export const MAXIMO_IMAGENES_SIMULTANEAS = 3;

@Global()
@Module({
  providers: [
    {
      provide: LIMITADOR_EXPORTACIONES,
      useFactory: () => new Limitador(MAXIMO_EXPORTACIONES_SIMULTANEAS),
    },
    {
      provide: LIMITADOR_IMAGENES,
      useFactory: () => new Limitador(MAXIMO_IMAGENES_SIMULTANEAS),
    },
  ],
  exports: [LIMITADOR_EXPORTACIONES, LIMITADOR_IMAGENES],
})
export class ConcurrencyModule {}
