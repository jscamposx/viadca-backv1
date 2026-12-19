import {
  clavesCandidatas,
  clavesDeRespaldo,
  LARGO_MAXIMO_CLAVE,
} from '../src/mayoristas/domain/generador-clave';

/**
 * Antes esto era imposible de probar: la generación de claves estaba
 * entretejida con `findOne`, así que comprobar qué clave sale para un nombre
 * dado pedía una base de datos. Ahora es una función pura.
 */
describe('clavesCandidatas', () => {
  const ENERO_2026 = new Date(2026, 0, 15, 10, 30);

  it('toma dos letras de cada palabra y del tipo, más el año', () => {
    const [primera] = clavesCandidatas('Viajes Mundo', 'Terrestre', ENERO_2026);

    expect(primera).toBe('VIMUTE2026');
  });

  it('ignora lo que no sean letras al cortar', () => {
    const [primera] = clavesCandidatas('3M Tours', 'Aéreo', ENERO_2026);

    // El '3' no cuenta: de "3M" solo queda "M", que no llega a dos letras, así
    // que se usa tal cual.
    expect(primera).toMatch(/^M?.?TO/);
    expect(primera).toContain('2026');
  });

  it('conserva los acentos como letras válidas', () => {
    const [primera] = clavesCandidatas('Áurea Viajes', 'Aéreo', ENERO_2026);

    expect(primera).toBe('ÁUVIAÉ2026');
  });

  it('usa XX cuando una parte no tiene letras', () => {
    const [primera] = clavesCandidatas('Sol', '123', ENERO_2026);

    // Sin segunda palabra y sin letras en el tipo: XX por partida doble.
    expect(primera).toBe('SOXXXX2026');
  });

  it('genera 27 candidatas con nombre de dos palabras', () => {
    expect(
      clavesCandidatas('Viajes Mundo', 'Terrestre', ENERO_2026),
    ).toHaveLength(27);
  });

  it('añade 4 candidatas extra cuando el nombre es de una sola palabra', () => {
    const claves = clavesCandidatas('Sol', 'Terrestre', ENERO_2026);

    expect(claves).toHaveLength(31);
  });

  /**
   * Este es el motivo de que existan esas cuatro extra, y el código anterior lo
   * tenía sin explicar: con una sola palabra la segunda parte es siempre 'XX',
   * así que el bucle intermedio no aporta nada y las 27 candidatas se quedan en
   * un tercio. Con una palabra corta colapsan aún más, porque el
   * desplazamiento se recorta y 'Sol' da 'SO' para i=0 y 'OL' para i=1 e i=2.
   */
  it('con una sola palabra, las 27 primeras no son 27 distintas', () => {
    const claves = clavesCandidatas('Sol', 'Terrestre', ENERO_2026);

    // 2 variantes del nombre x 1 ('XX') x 3 del tipo = 6
    expect(new Set(claves.slice(0, 27)).size).toBe(6);
    expect(new Set(claves).size).toBe(10);
  });

  it('con dos palabras largas sí aprovecha las 27', () => {
    const claves = clavesCandidatas('Mundo Viajes', 'Terrestre', ENERO_2026);

    expect(new Set(claves).size).toBe(27);
  });

  it('no produce claves más largas que la columna', () => {
    const nombreLargo = 'A'.repeat(500) + ' ' + 'B'.repeat(500);

    for (const clave of clavesCandidatas(nombreLargo, 'C'.repeat(500))) {
      expect(clave.length).toBeLessThanOrEqual(LARGO_MAXIMO_CLAVE);
    }
  });

  it('tolera nombre vacío sin reventar', () => {
    expect(() => clavesCandidatas('', '', ENERO_2026)).not.toThrow();
    expect(clavesCandidatas('', '', ENERO_2026)[0]).toBe('XXXXXX2026');
  });

  it('usa el año de la fecha que se le pasa', () => {
    const otroAnio = new Date(2030, 5, 1);

    expect(clavesCandidatas('Sol Luna', 'Aéreo', otroAnio)[0]).toContain(
      '2030',
    );
  });
});

describe('clavesDeRespaldo', () => {
  const FECHA = new Date(2026, 2, 7, 9, 5); // 7 de marzo, 09:05

  it('añade día, luego hora, luego timestamp', () => {
    const [conDia, conHora, conTimestamp] = clavesDeRespaldo('BASE2026', FECHA);

    expect(conDia).toBe('BASE20260307');
    expect(conHora).toBe('BASE202603070905');
    expect(conTimestamp).toBe(`BASE2026${FECHA.getTime()}`);
  });

  it('la última no puede chocar: lleva el timestamp', () => {
    const a = clavesDeRespaldo('BASE', new Date(1000))[2];
    const b = clavesDeRespaldo('BASE', new Date(2000))[2];

    expect(a).not.toBe(b);
  });

  it('recorta al largo de la columna', () => {
    for (const clave of clavesDeRespaldo('X'.repeat(300), FECHA)) {
      expect(clave.length).toBeLessThanOrEqual(LARGO_MAXIMO_CLAVE);
    }
  });
});
