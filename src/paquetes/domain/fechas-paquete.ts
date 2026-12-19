import { BadRequestException } from '@nestjs/common';

/**
 * Fechas de un paquete: lectura, validación y duración.
 *
 * Estaba dentro de `create` y repetido con variaciones en `update`. Es lógica
 * pura, así que aquí se puede comprobar; dentro de `create` hacía falta una
 * transacción y siete repositorios para llegar a ella.
 */

export interface RangoDeFechas {
  inicio: Date;
  fin: Date;
  /** Días que dura el viaje, contando el primero y el último. */
  duracionDias: number;
}

/**
 * Convierte `YYYY-MM-DD` a una fecha en **hora local**.
 *
 * Esto es deliberado y no se debe «arreglar» pasando la cadena a `new Date()`:
 * `new Date('2026-03-07')` la interpreta como UTC, así que en un servidor al
 * oeste de Greenwich la fecha se convierte en el 6 de marzo. Construyéndola con
 * (año, mes, día) se queda en el día que el usuario escribió.
 *
 * El mes va menos uno porque en JavaScript enero es 0.
 */
export function leerFechaLocal(texto: string): Date {
  const [anio, mes, dia] = (texto ?? '').split('-').map(Number);

  return new Date(anio, mes - 1, dia);
}

/**
 * Duración en días, contando ambos extremos.
 *
 * Un viaje que empieza y acaba el mismo día dura 1 día, no 0: de ahí el `+ 1`.
 * Se usa `Math.abs` y `Math.ceil` igual que el original, lo que significa que
 * un cambio de horario de verano a mitad del rango (23 o 25 horas) no desplaza
 * la cuenta.
 */
export function calcularDuracionDias(inicio: Date, fin: Date): number {
  const milisegundos = Math.abs(fin.getTime() - inicio.getTime());

  return Math.ceil(milisegundos / (1000 * 60 * 60 * 24)) + 1;
}

/**
 * Lee y valida el rango, con los mismos mensajes de error que había.
 *
 * Los textos se conservan literales porque llegan al cliente en el cuerpo del
 * 400.
 *
 * **`permitirMismoDia` existe porque `create` y `update` NO validaban igual**, y
 * eso es un fallo real que el refactor destapa en vez de tapar:
 *
 *   - `create` comparaba `fin < inicio`, así que un paquete de un solo día se
 *     podía crear.
 *   - `update` comparaba `fin <= inicio`, así que ese mismo paquete no se podía
 *     actualizar manteniendo su fecha: devolvía 400.
 *
 * Unificarlos en silencio cambiaría el comportamiento de uno de los dos
 * endpoints, así que cada llamada pasa el suyo. Cuál es el correcto es decisión
 * de producto: si un viaje de un día es válido, `update` está mal; si no lo es,
 * lo está `create`.
 */
export function leerRangoDeFechas(
  fechaInicio: string,
  fechaFin: string,
  { permitirMismoDia = true }: { permitirMismoDia?: boolean } = {},
): RangoDeFechas {
  const inicio = leerFechaLocal(fechaInicio);
  const fin = leerFechaLocal(fechaFin);

  if (isNaN(inicio.getTime()) || isNaN(fin.getTime())) {
    throw new BadRequestException('Fechas inválidas');
  }

  const invalido = permitirMismoDia ? fin < inicio : fin <= inicio;

  if (invalido) {
    throw new BadRequestException(
      'La fecha de fin debe ser posterior a la fecha de inicio',
    );
  }

  return { inicio, fin, duracionDias: calcularDuracionDias(inicio, fin) };
}
