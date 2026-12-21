/**
 * Limitador de concurrencia.
 *
 * **Por qué no `p-limit`.** El README lo recomendaba, «o semáforo nativo en TS».
 * `p-limit@7` es `type: module`, y este proyecto es CommonJS: la última versión
 * que se puede `require` es la 3.1.0, de 2020. Entre fijar una dependencia
 * abandonada en un major viejo y escribir treinta líneas que se pueden probar,
 * esto segundo sale más barato de mantener y no añade superficie de suministro.
 *
 * **Qué hace y qué no.** Limita cuántas tareas corren a la vez; las demás
 * esperan su turno. No rechaza por cola llena, a diferencia del
 * `RequestQueueService` al que sustituye, que devolvía error pasadas 200. Esa
 * parte la cubre el `@Throttle` de cada ruta, que acota la *entrada*: limitar
 * dos veces lo mismo solo habría dado dos sitios donde mirar cuando algo se
 * atasca.
 *
 * El orden es FIFO: quien llega primero, pasa primero.
 */
export class Limitador {
  private enCurso = 0;
  private readonly esperando: Array<() => void> = [];

  constructor(private readonly maximoSimultaneo: number) {
    if (!Number.isInteger(maximoSimultaneo) || maximoSimultaneo < 1) {
      throw new Error(
        `El máximo simultáneo debe ser un entero de 1 o más, no ${maximoSimultaneo}`,
      );
    }
  }

  /**
   * Corre la tarea cuando haya hueco y devuelve su resultado.
   *
   * Si la tarea falla, el hueco se libera igual: el `finally` es lo que impide
   * que un error vaya cerrando el limitador poco a poco hasta dejarlo bloqueado
   * para siempre. Es el fallo clásico de esta clase de código, y por eso tiene
   * su propia prueba.
   */
  async ejecutar<T>(tarea: () => Promise<T>): Promise<T> {
    await this.pedirTurno();

    try {
      return await tarea();
    } finally {
      this.liberarTurno();
    }
  }

  /** Cuántas tareas corren ahora mismo. Para pruebas y diagnóstico. */
  get activas(): number {
    return this.enCurso;
  }

  /** Cuántas esperan turno. Para pruebas y diagnóstico. */
  get enEspera(): number {
    return this.esperando.length;
  }

  private pedirTurno(): Promise<void> {
    if (this.enCurso < this.maximoSimultaneo) {
      this.enCurso += 1;
      return Promise.resolve();
    }

    return new Promise<void>((seguir) => {
      this.esperando.push(seguir);
    });
  }

  private liberarTurno(): void {
    const siguiente = this.esperando.shift();

    if (siguiente) {
      // El hueco pasa directamente al siguiente: no se decrementa `enCurso`
      // porque nadie llega a verlo libre.
      siguiente();
      return;
    }

    this.enCurso -= 1;
  }
}
