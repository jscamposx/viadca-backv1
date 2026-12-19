import * as ExcelJS from 'exceljs';
import { PaqueteExcelTemplate } from '../src/excel/templates/paquete-excel.template';
import { ExcelDataFormatterService } from '../src/excel/services/excel-data-formatter.service';
import { Paquete } from '../src/paquetes/entidades/paquete.entity';

/**
 * Caracterización de la plantilla de Excel.
 *
 * La plantilla son 1.400 líneas sin una sola prueba, y el requisito previo de
 * la Fase 4 es cubrir el comportamiento actual **antes** de mover nada. Esto es
 * ese arnés: genera un libro de verdad y fija lo que sale.
 *
 * Lo que se comprueba es el **resultado**, no la implementación: nombres de
 * hojas, textos de celda, celdas combinadas, fórmulas y anchos. Así las pruebas
 * sobreviven a que los métodos se repartan en archivos, que es justo lo que
 * viene después. Si el reparto cambiara una celda de sitio, aquí se vería.
 *
 * No afirma que la salida sea correcta ni bonita: afirma que es **la misma**.
 */
describe('PaqueteExcelTemplate (caracterización)', () => {
  const URL_BASE = 'https://staging.viadca.test';

  /**
   * El reloj va congelado, y no es un detalle menor.
   *
   * La plantilla estampa «Cotización generada: ... a las HH:MM» en cuatro
   * celdas, así que una instantánea tomada sin congelar el reloj **caduca al
   * minuto siguiente**. La primera versión de estas pruebas lo hacía, y pasó
   * verde unos minutos antes de empezar a fallar sola.
   */
  const AHORA = new Date('2026-06-15T10:30:00');

  beforeAll(() => {
    jest.useFakeTimers({
      now: AHORA,
      doNotFake: ['setTimeout', 'setInterval', 'nextTick', 'setImmediate'],
    });
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  function paqueteDePrueba(extra: Partial<Paquete> = {}): Paquete {
    return {
      id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      codigoUrl: 'ABC12',
      titulo: 'Cancún Todo Incluido',
      precio_total: 25000,
      duracion_dias: 7,
      personas: 2,
      moneda: 'MXN',
      activo: true,
      favorito: false,
      tipoAcceso: 'publico',
      descuento: 2000,
      anticipo: 5000,
      precio_vuelo: 8000,
      precio_hospedaje: 12000,
      fecha_inicio: new Date('2026-03-01T00:00:00'),
      fecha_fin: new Date('2026-03-08T00:00:00'),
      notas: 'Incluye traslados',
      descripcion: 'Una semana en la Riviera Maya',
      creadoEn: new Date('2026-01-15T10:30:00'),
      actualizadoEn: new Date('2026-01-20T12:00:00'),
      // La forma real de la entidad: ciudad/estado/pais y `orden`. No hay
      // campo `destino`; `buildTemplate` lo compone antes de pasar la lista.
      destinos: [
        {
          id: 'd1',
          ciudad: 'Cancún',
          estado: 'Q. Roo',
          pais: 'México',
          orden: 1,
        },
        {
          id: 'd2',
          ciudad: 'Playa del Carmen',
          estado: 'Q. Roo',
          pais: 'México',
          orden: 2,
        },
      ],
      hotel: {
        id: 'h1',
        nombre: 'Hotel Riu',
        estrellas: 5,
        isCustom: false,
        total_calificaciones: 1200,
        imagenes: [],
      },
      itinerarios: [
        { id: 'i1', dia_numero: 1, descripcion: 'Llegada y check-in' },
        { id: 'i2', dia_numero: 2, descripcion: 'Tour a Isla Mujeres' },
      ],
      mayoristas: [
        { id: 'm1', nombre: 'Mayorista Uno', tipo_producto: 'Paquete' },
      ],
      usuariosAutorizados: [],
      imagenes: [],
      ...extra,
    } as unknown as Paquete;
  }

  async function generarLibro(paquete: Paquete, cliente?: string) {
    const formatter = new ExcelDataFormatterService();
    const resultado = await PaqueteExcelTemplate.createTemplate(
      paquete,
      formatter.formatPaqueteData(paquete),
      cliente,
      URL_BASE,
    );

    if ('error' in resultado) {
      throw new Error(`no debería fallar: ${resultado.errors.join(', ')}`);
    }

    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(resultado.buffer as unknown as ArrayBuffer);
    return libro;
  }

  /** Todo el texto de una hoja, celda por celda, con su referencia. */
  function celdasConTexto(hoja: ExcelJS.Worksheet): Array<[string, string]> {
    const salida: Array<[string, string]> = [];
    hoja.eachRow({ includeEmpty: false }, (fila) => {
      fila.eachCell({ includeEmpty: false }, (celda) => {
        const v = celda.value;
        if (v === null || v === undefined) return;
        const texto =
          typeof v === 'object' && v !== null && 'richText' in v
            ? (v as ExcelJS.CellRichTextValue).richText
                .map((t) => t.text)
                .join('')
            : typeof v === 'object' && v !== null && 'text' in v
              ? String((v as ExcelJS.CellHyperlinkValue).text)
              : String(v);
        if (texto.trim() !== '') salida.push([celda.address, texto]);
      });
    });
    return salida;
  }

  describe('estructura del libro', () => {
    it('genera un buffer no vacío', async () => {
      const formatter = new ExcelDataFormatterService();
      const paquete = paqueteDePrueba();
      const resultado = await PaqueteExcelTemplate.createTemplate(
        paquete,
        formatter.formatPaqueteData(paquete),
        'Ana',
        URL_BASE,
      );

      expect('error' in resultado).toBe(false);
      if ('error' in resultado) return;
      expect(resultado.buffer.length).toBeGreaterThan(1000);
    });

    it('crea exactamente las hojas que crea hoy', async () => {
      const libro = await generarLibro(paqueteDePrueba(), 'Ana');

      expect(libro.worksheets.map((h) => h.name)).toMatchSnapshot('hojas');
    });
  });

  describe('contenido de las celdas', () => {
    it('fija todo el texto de la hoja principal', async () => {
      const libro = await generarLibro(paqueteDePrueba(), 'Ana');

      expect(celdasConTexto(libro.worksheets[0])).toMatchSnapshot(
        'hoja-principal',
      );
    });

    it('fija todo el texto del resto de hojas', async () => {
      const libro = await generarLibro(paqueteDePrueba(), 'Ana');

      for (const hoja of libro.worksheets.slice(1)) {
        expect(celdasConTexto(hoja)).toMatchSnapshot(`hoja-${hoja.name}`);
      }
    });

    it('fija las celdas combinadas, que es donde más duele un descuadre', async () => {
      const libro = await generarLibro(paqueteDePrueba(), 'Ana');

      const combinadas = libro.worksheets.map((h) => ({
        hoja: h.name,
        rangos: [...(h.model.merges ?? [])].sort(),
      }));

      expect(combinadas).toMatchSnapshot('combinadas');
    });

    it('fija los anchos de columna', async () => {
      const libro = await generarLibro(paqueteDePrueba(), 'Ana');

      const anchos = libro.worksheets.map((h) => ({
        hoja: h.name,
        anchos: h.columns?.map((c) => c.width ?? null) ?? [],
      }));

      expect(anchos).toMatchSnapshot('anchos');
    });
  });

  describe('la URL pública entra por parámetro', () => {
    it('usa el dominio que se le pasa, no uno escrito a mano', async () => {
      const libro = await generarLibro(paqueteDePrueba(), 'Ana');

      const todo = libro.worksheets
        .flatMap((h) => celdasConTexto(h).map(([, t]) => t))
        .join(' | ');

      // El enlace al paquete usa el dominio que entra por parámetro.
      expect(todo).toContain(`${URL_BASE}/paquetes/ABC12`);

      // Pero `www.viadca.app` sigue apareciendo, y aquí está bien: es el dato
      // de contacto de la agencia en el pie, no el enlace al paquete. Dos
      // cosas distintas que se parecen, y por eso queda dicho: si alguien
      // «arregla» el pie metiéndole la URL de staging, esta prueba lo frena.
      expect(todo).toContain('🌐 www.viadca.app');
      expect(todo).not.toContain(`${URL_BASE} `);
    });

    it('el enlace apunta al codigoUrl del paquete', async () => {
      const libro = await generarLibro(
        paqueteDePrueba({ codigoUrl: 'ZZ999' } as Partial<Paquete>),
        'Ana',
      );

      const todo = libro.worksheets
        .flatMap((h) => celdasConTexto(h).map(([, t]) => t))
        .join(' | ');

      expect(todo).toContain('ZZ999');
    });
  });

  describe('detalles de la salida que conviene tener fijados', () => {
    it('la tabla de destinos concatena ciudad, estado y país', async () => {
      const libro = await generarLibro(paqueteDePrueba(), 'Ana');

      const textos = celdasConTexto(libro.worksheets[0]).map(([, t]) => t);

      expect(textos).toContain('Cancún, Q. Roo, México');
      expect(textos).toContain('Playa del Carmen, Q. Roo, México');
    });

    it('el año del pie está escrito a mano y no sigue al reloj', async () => {
      const libro = await generarLibro(paqueteDePrueba(), 'Ana');

      const textos = celdasConTexto(libro.worksheets[0]).map(([, t]) => t);
      const pie = textos.find((t) => t.includes('© '));

      // Está fijado en 2025. No lo cambio porque corregirlo altera todos los
      // Excel que ya se emiten, pero que quede escrito: a partir de 2026 el
      // documento sale con un año anterior al de su generación.
      expect(pie).toContain('© 2025');
      expect(pie).not.toContain(String(AHORA.getFullYear()));
    });
  });

  describe('validación', () => {
    it.each([
      ['sin título', { titulo: '' }, 'El título del paquete es requerido'],
      ['precio cero', { precio_total: 0 }, 'El precio debe ser mayor a 0'],
      ['duración cero', { duracion_dias: 0 }, 'La duración debe ser mayor a 0'],
    ])('rechaza un paquete %s', async (_caso, parche, mensaje) => {
      const formatter = new ExcelDataFormatterService();
      const paquete = paqueteDePrueba(parche as Partial<Paquete>);
      const resultado = await PaqueteExcelTemplate.createTemplate(
        paquete,
        formatter.formatPaqueteData(paquete),
        'Ana',
        URL_BASE,
      );

      expect('error' in resultado).toBe(true);
      if (!('error' in resultado)) return;
      expect(resultado.errors).toContain(mensaje);
    });

    it('acumula varios errores a la vez', async () => {
      const formatter = new ExcelDataFormatterService();
      const paquete = paqueteDePrueba({
        titulo: '',
        precio_total: 0,
      } as Partial<Paquete>);
      const resultado = await PaqueteExcelTemplate.createTemplate(
        paquete,
        formatter.formatPaqueteData(paquete),
        'Ana',
        URL_BASE,
      );

      if (!('error' in resultado)) throw new Error('debería fallar');
      expect(resultado.errors).toHaveLength(2);
    });
  });

  describe('casos que no deben romper la generación', () => {
    it('sin cliente', async () => {
      const libro = await generarLibro(paqueteDePrueba());

      expect(libro.worksheets.length).toBeGreaterThan(0);
    });

    it('sin hotel, sin destinos y sin itinerario', async () => {
      const libro = await generarLibro(
        paqueteDePrueba({
          hotel: null,
          destinos: [],
          itinerarios: [],
        } as unknown as Partial<Paquete>),
        'Ana',
      );

      expect(celdasConTexto(libro.worksheets[0]).length).toBeGreaterThan(0);
    });

    it('sin mayoristas y sin desglose de precios', async () => {
      const libro = await generarLibro(
        paqueteDePrueba({
          mayoristas: [],
          precio_vuelo: null,
          precio_hospedaje: null,
          descuento: null,
          anticipo: null,
        } as unknown as Partial<Paquete>),
        'Ana',
      );

      expect(celdasConTexto(libro.worksheets[0]).length).toBeGreaterThan(0);
    });
  });
});
