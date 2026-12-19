import { ValidationPipe, BadRequestException } from '@nestjs/common';
import { PaquetesQueryDto } from './paquetes-query.dto';
import { MayoristasQueryDto } from '../../mayoristas/presentation/dto/mayoristas-query.dto';
import { PaginationDto } from './pagination.dto';

/**
 * Estas pruebas usan el `ValidationPipe` con EXACTAMENTE las mismas opciones
 * que `main.ts`, porque lo que se quiere comprobar no es el DTO en abstracto
 * sino qué sobrevive al pipe real.
 *
 * El riesgo que cubren: `whitelist: true` descarta las propiedades que el DTO
 * no declara. Si un filtro que el servicio sí acepta no estuviera declarado,
 * desaparecería en silencio y el listado saldría sin filtrar — el panel de
 * administración seguiría respondiendo 200 con datos equivocados.
 */
const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: false,
  transform: true,
  transformOptions: {
    enableImplicitConversion: true,
    excludeExtraneousValues: false,
  },
  enableDebugMessages: false,
  disableErrorMessages: false,
  exceptionFactory: (errors) =>
    new BadRequestException({
      message: errors,
      error: 'Bad Request',
      statusCode: 400,
    }),
});

const transformar = <T>(valor: unknown, metatype: new () => T): Promise<T> =>
  pipe.transform(valor, { type: 'query', metatype }) as Promise<T>;

describe('PaquetesQueryDto a través del ValidationPipe real', () => {
  // La lista blanca del servicio, copiada a propósito: si alguien añade un
  // filtro allí y no aquí, esta prueba falla y obliga a declararlo en el DTO.
  const FILTROS_DEL_SERVICIO = [
    'activo',
    'favorito',
    'tipoAcceso',
    'moneda',
    'titulo',
    'personas',
    'precio_total',
    'descuento',
    'mayorista',
    'mayoristaNombre',
    'mayoristaId',
    'tipoProducto',
  ];

  const VALORES_VALIDOS: Record<string, string> = {
    activo: 'true',
    favorito: 'false',
    tipoAcceso: 'privado',
    moneda: 'USD',
    titulo: 'Cancún',
    personas: '4',
    precio_total: '15000',
    descuento: '10',
    mayorista: 'Price',
    mayoristaNombre: 'Price Travel',
    mayoristaId: 'b3f1c2d4-0000-4000-8000-000000000000',
    tipoProducto: 'hotel',
  };

  it.each(FILTROS_DEL_SERVICIO)(
    'conserva el filtro "%s" que el servicio sí sabe traducir',
    async (filtro) => {
      const resultado = await transformar(
        { [filtro]: VALORES_VALIDOS[filtro] },
        PaquetesQueryDto,
      );

      expect(Object.keys(resultado)).toContain(filtro);
      expect(resultado[filtro]).toBeDefined();
    },
  );

  it('declara TODOS los filtros de la lista blanca del servicio', async () => {
    const todos = await transformar(VALORES_VALIDOS, PaquetesQueryDto);
    const declarados = Object.keys(todos);

    const ausentes = FILTROS_DEL_SERVICIO.filter(
      (f) => !declarados.includes(f),
    );
    expect(ausentes).toEqual([]);
  });

  it('descarta un query param desconocido en vez de pasarlo al servicio', async () => {
    const resultado = await transformar(
      { titulo: 'Cancún', inventado: 'x', 'p.titulo); DROP TABLE': '1' },
      PaquetesQueryDto,
    );

    expect(Object.keys(resultado)).toContain('titulo');
    expect(Object.keys(resultado)).not.toContain('inventado');
    expect(Object.keys(resultado)).not.toContain('p.titulo); DROP TABLE');
  });

  it('no devuelve 400 por un parámetro de más (rompe-caché, utm_*)', async () => {
    await expect(
      transformar(
        { _t: '1736899200000', utm_source: 'news' },
        PaquetesQueryDto,
      ),
    ).resolves.toBeDefined();
  });

  it('conserva pais para que el servicio dé un 400 explícito', async () => {
    // `pais` no está en la lista blanca del servicio: tiene que LLEGAR para
    // recibir «Filtro no permitido: pais». Si el pipe lo descartara, la
    // respuesta saldría sin filtrar y el cliente no se enteraría.
    const resultado = await transformar({ pais: 'México' }, PaquetesQueryDto);
    expect(resultado.pais).toBe('México');
  });

  it('rechaza un tipoAcceso fuera del enum', async () => {
    await expect(
      transformar({ tipoAcceso: 'secreto' }, PaquetesQueryDto),
    ).rejects.toThrow(BadRequestException);
  });

  it('rechaza una moneda fuera del enum', async () => {
    await expect(
      transformar({ moneda: 'EUR' }, PaquetesQueryDto),
    ).rejects.toThrow(BadRequestException);
  });

  it('rechaza un sortBy no permitido', async () => {
    await expect(
      transformar({ sortBy: 'precio_vuelo' }, PaquetesQueryDto),
    ).rejects.toThrow(BadRequestException);
  });

  it('normaliza sortOrder a mayúsculas', async () => {
    const resultado = await transformar({ sortOrder: 'asc' }, PaquetesQueryDto);
    expect(resultado.sortOrder).toBe('ASC');
  });

  it('aplica los valores por defecto de page y limit', async () => {
    const resultado = await transformar({}, PaquetesQueryDto);
    expect(resultado.page).toBe(1);
    expect(resultado.limit).toBe(6);
  });

  it('rechaza un limit no numérico en vez de pasar NaN a take()', async () => {
    await expect(
      transformar({ limit: 'muchos' }, PaquetesQueryDto),
    ).rejects.toThrow(BadRequestException);
  });

  it('rechaza page 0 y limit negativo', async () => {
    await expect(transformar({ page: '0' }, PaquetesQueryDto)).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      transformar({ limit: '-5' }, PaquetesQueryDto),
    ).rejects.toThrow(BadRequestException);
  });
});

describe('MayoristasQueryDto', () => {
  it.each(['nombre', 'tipoProducto', 'clave'])(
    'conserva el filtro "%s"',
    async (filtro) => {
      const resultado = await transformar(
        { [filtro]: 'valor' },
        MayoristasQueryDto,
      );
      expect(Object.keys(resultado)).toContain(filtro);
    },
  );

  it('descarta los filtros que son de paquetes, no suyos', async () => {
    const resultado = await transformar(
      { nombre: 'Price', tipoAcceso: 'privado', moneda: 'USD' },
      MayoristasQueryDto,
    );

    expect(Object.keys(resultado)).toContain('nombre');
    expect(Object.keys(resultado)).not.toContain('tipoAcceso');
    expect(Object.keys(resultado)).not.toContain('moneda');
  });
});

describe('PaginationDto (base)', () => {
  it('ya no acepta filtros arbitrarios: el index signature se eliminó', async () => {
    const resultado = await transformar(
      { search: 'playa', activo: 'true', loQueSea: '1' },
      PaginationDto,
    );

    expect(resultado.search).toBe('playa');
    expect(Object.keys(resultado)).not.toContain('activo');
    expect(Object.keys(resultado)).not.toContain('loQueSea');
  });
});
