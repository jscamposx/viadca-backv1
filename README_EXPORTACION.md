# Informe Técnico: Rediseño y Arquitectura de Exportación (PDF y Excel) — Viadca Back v1

> **Resumen ejecutivo:** La exportación actual de cotizaciones en **PDF** (`src/pdf/`, 2 archivos, 278 líneas) y **Excel** (`src/excel/`, 5 archivos, 2,004 líneas) presenta problemas graves de arquitectura, brechas de seguridad, errores funcionales y un diseño visual limitado o monolítico. Este informe propone una solución unificada bajo el módulo **`documents`** (Clean Architecture) orientada a **elevar significativamente la complejidad y calidad visual** de ambos formatos sin comprometer la estabilidad del servidor.

> [!IMPORTANT]
> **Restricción de infraestructura (costo \$0 adicional):** Toda la solución está diseñada para ejecutarse en **una sola instancia con CPU y RAM mínimos** (Node.js + MySQL 8 + Cloudinary ya contratado), **sin** servicios externos adicionales ni motores pesados en el servidor (descartando expresamente Chromium/Puppeteer, Redis y BullMQ).

---

## 📑 Tabla de contenido

1. [Diagnóstico del estado actual (PDF, Excel y seguridad)](#1-diagnóstico-del-estado-actual-pdf-excel-y-seguridad)
   - [1.1 Hallazgos en exportación PDF (`src/pdf/pdf.service.ts`)](#11-hallazgos-en-exportación-pdf-srcpdfpdfservicets)
   - [1.2 Hallazgos en exportación Excel (`src/excel/*`)](#12-hallazgos-en-exportación-excel-srcexcel)
   - [1.3 Seguridad y transporte (`src/paquetes/paquetes.controller.ts`)](#13-seguridad-y-transporte-srcpaquetespaquetescontrollerts)
   - [1.4 Análisis de la referencia visual (`COTIZACIÓN EJEMPLO (1).pdf`)](#14-análisis-de-la-referencia-visual-cotización-ejemplo-1pdf)
   - [1.5 Tabla resumen de brechas críticas](#15-tabla-resumen-de-brechas-críticas)
2. [Arquitectura unificada del módulo `documents`](#2-arquitectura-unificada-del-módulo-documents)
   - [2.1 Pipeline unificado de exportación](#21-pipeline-unificado-de-exportación)
   - [2.2 Estructura de carpetas del módulo](#22-estructura-de-carpetas-del-módulo)
   - [2.3 Contrato único compartido (`PackageExportDocument`)](#23-contrato-único-compartido-packageexportdocument)
3. [Solución para PDF de alta complejidad visual (bajo CPU/RAM)](#3-solución-para-pdf-de-alta-complejidad-visual-bajo-cpuram)
   - [3.1 Comparativa de motores PDF bajo restricción de recursos](#31-comparativa-de-motores-pdf-bajo-restricción-de-recursos)
   - [3.2 Motor recomendado: `pdfmake` (principal) vs. `PDFKit` modular / `Typst`](#32-motor-recomendado-pdfmake-principal-vs-pdfkit-modular--typst)
   - [3.3 Sistema de diseño editorial propuesto](#33-sistema-de-diseño-editorial-propuesto)
   - [3.4 Optimización de imágenes y assets sin consumir CPU del servidor](#34-optimización-de-imágenes-y-assets-sin-consumir-cpu-del-servidor)
   - [3.5 Ejemplo de implementación modular (`buildHotelCard` + `PackagePdfGenerator`)](#35-ejemplo-de-implementación-modular-buildhotelcard--packagepdfgenerator)
4. [Solución para Excel de alta complejidad visual y funcional](#4-solución-para-excel-de-alta-complejidad-visual-y-funcional)
   - [4.1 Enfoque recomendado: `ExcelJS` modular + formatos condicionales](#41-enfoque-recomendado-exceljs-modular--formatos-condicionales)
   - [4.2 Diseño multi-hoja propuesto (3 hojas cliente + 1 hoja admin)](#42-diseño-multi-hoja-propuesto-3-hojas-cliente--1-hoja-admin)
   - [4.3 Mejoras técnicas clave (fórmulas, estilos cacheados y seguridad)](#43-mejoras-técnicas-clave-fórmulas-estilos-cacheados-y-seguridad)
   - [4.4 Ejemplo: sanitización y bloque financiero con fórmulas reales](#44-ejemplo-sanitización-y-bloque-financiero-con-fórmulas-reales)
5. [Seguridad, rendimiento y presupuesto de recursos (costo \$0)](#5-seguridad-rendimiento-y-presupuesto-de-recursos-costo-0)
   - [5.1 Control de acceso, throttling y transporte](#51-control-de-acceso-throttling-y-transporte)
   - [5.2 Caché inteligente sin Redis (`ETag` + disco `/tmp` opcional)](#52-caché-inteligente-sin-redis-etag--disco-tmp-opcional)
   - [5.3 Presupuesto estimado de RAM y CPU por exportación](#53-presupuesto-estimado-de-ram-y-cpu-por-exportación)
6. [Plan de implementación paso a paso](#6-plan-de-implementación-paso-a-paso)
   - [6.1 Metodología y reglas de trabajo](#61-metodología-y-reglas-de-trabajo)
   - [6.2 Flujo visual entre fases y puntos de control](#62-flujo-visual-entre-fases-y-puntos-de-control)
   - [6.3 Detalle operativo y checklist por fase (Fases 0 a 5)](#63-detalle-operativo-y-checklist-por-fase-fases-0-a-5)
   - [6.4 Impacto en frontend y estrategia de rollback](#64-impacto-en-frontend-y-estrategia-de-rollback)

---

## 1. Diagnóstico del estado actual (PDF, Excel y seguridad)

### 1.1 Hallazgos en exportación PDF (`src/pdf/pdf.service.ts`)

1. **Acoplamiento directo a TypeORM:** `PdfModule` registra `TypeOrmModule.forFeature([Paquete])` y `PdfService` (267 líneas) inyecta `@InjectRepository(Paquete)` directamente (`src/pdf/pdf.service.ts:23-24`), violando las fronteras modulares.
2. **Datos cargados y desperdiciados:** La consulta carga 5 relaciones (`['destinos', 'imagenes', 'hotel', 'hotel.imagenes', 'itinerarios']`, línea 30), pero el renderizado **ignora por completo** `hotel`, `imagenes`, `itinerarios`, `incluye`, `no_incluye`, `descuento` y `anticipo`.
3. **Layout rígido y recorte silencioso:** Fuerza manualmente exactamente 2 páginas (`addPage()` en líneas 71 y 75) con coordenadas `y` fijas. Si `requisitos` supera `maxHeight = 450` (línea 161), simplemente **corta el texto con `break`** (`línea 233`) sin paginar.
4. **Código incompleto y textos con errores visibles:**
   - En las líneas 138–140 (`// Ubicación (Origen)`) configura `fontSize(12)`, `fillColor` y `font`, pero **nunca llama a `.text()`**.
   - En los términos hardcodeados (línea 205) aparece literal `"Viadca, , , , Mexico.."` y `"No acumulable con otras promociones."` repetido dos veces.
5. **Ruta de logo frágil y lectura síncrona por request:** `path.join(process.cwd(), 'src', 'assets', 'imagenes', 'logo.png')` (línea 85) con `fs.existsSync` síncrono en cada petición (en producción `nest build` copia los assets a `dist/assets`).
6. **Tipografía básica y buffering completo:** Usa únicamente `Helvetica` (sin fuentes TTF/OTF embebidas ni soporte iconográfico limpio) y acumula todas las páginas con `bufferPages: true` + `Buffer.concat(buffers)`.

---

### 1.2 Hallazgos en exportación Excel (`src/excel/*`)

1. **Monolito de 1,766 líneas y configuración contradictoria:**
   - `src/excel/templates/paquete-excel.template.ts` (**1,766 líneas**) concentra colores (`COLORS`: `0F3D73`), textos, datos de contacto, definición de ~290 líneas de estilos (`getStyles()`, líneas 170–460), validaciones, lógica de negocio y construcción de 2 hojas.
   - Entra en conflicto directo con `src/excel/config/template.config.ts` (113 líneas), que define otra paleta (`2E5BBA`), otro tamaño de papel (`paperSize: 9` A4) y etiquetas distintas que `PaqueteExcelTemplate` ni siquiera reutiliza.
2. **Datos de contacto y URLs hardcodeados:** `DEFAULT_CONTACT` (`paquete-excel.template.ts:83-89`) fija teléfono, email, WhatsApp y dirección en código en vez de consultar la tabla `contacto`, y `generateWebsiteUrl` (línea 1199) hardcodea `https://www.viadca.app/paquetes/${codigoUrl}` ignorando `FRONTEND_URL`.
3. **Inconsistencia de formato numérico/monetario:** `ExcelDataFormatterService` y `PaqueteExcelTemplate` usan locale `es-ES` (`1.234,56`), mientras que `PdfService` usa `es-MX` (`$1,234.56`).
4. **Métodos *stub* y rotos:**
   - `addSimpleChart()` (`paquete-excel.template.ts:1307-1313`) declara un objeto local `chartData` y **no hace absolutamente nada** (ExcelJS no soporta crear gráficos nativos desde cero).
   - `generatePDF()` (`paquete-excel.template.ts:1315-1317`) devuelve `this.generateBuffer()`, es decir, **retorna un `.xlsx` bajo un método llamado `generatePDF`**.
5. **Sin fórmulas nativas ni tipos numéricos reales:** `ExcelDataFormatterService.formatBasicInfo()` (`src/excel/services/excel-data-formatter.service.ts:46-51`) calcula `precio_total / personas` en TypeScript y escribe **strings** formateados (`"$12,500.00"`), impidiendo que el usuario o agente edite cantidades/descuentos en Excel y vea recalcularse el total.
6. **Riesgo de Formula Injection (CSV/Excel Injection):** Los textos ingresados por usuario (`titulo`, `clienteName`, `notas`, `itinerario`) se asignan directo a `cell.value` sin escapar prefijos peligrosos (`=`, `+`, `-`, `@`, `\t`, `\r`).
7. **Lectura de disco en cada petición:** `fs.readFileSync(path.join(__dirname, '../../assets/imagenes/logo.png'))` (`paquete-excel.template.ts:542-545`) se ejecuta en cada descarga.

---

### 1.3 Seguridad y transporte (`src/paquetes/paquetes.controller.ts`)

1. **Endpoints administrativos sin guard ni rate limiting:**
   - `PaquetesController` (`@Controller('admin/paquetes')`, línea 116) **no tiene `@UseGuards(AdminGuard)` a nivel de clase**.
   - Ni `GET /admin/paquetes/excel/:id` (línea 276) ni `GET /admin/paquetes/pdf/:id` (línea 321) tienen `@UseGuards(AdminGuard)`.
   - Además, `GET /admin/paquetes/pdf/:id` tiene `@SkipThrottle()` (línea 322). Cualquier usuario no autenticado con un UUID puede disparar generación de PDFs/Excels y saturar el CPU mínimo del servidor.
2. **Manejo manual de Express (`@Res()`):** Ambos métodos manipulan `res.setHeader(...)`, `res.status(...).json(...)` y `res.end(buffer)` directamente, saltándose los interceptores y filtros globales de NestJS y devolviendo `error.message` interno en respuestas 500 (líneas 315 y 346).

---

### 1.4 Análisis de la referencia visual (`COTIZACIÓN EJEMPLO (1).pdf`)

Al inspeccionar `src/assets/imagenes/COTIZACIÓN EJEMPLO (1).pdf` (33 KB, 2 páginas), se observan elementos de diseño limpio que marcan el estándar visual esperado por el negocio y que el `PdfService` actual no logró replicar:
- **Cabecera limpia:** Logo corporativo (`Viadca By ZAFIRO TOURS`) a la izquierda, título `COTIZACIÓN` y fecha alineada a la derecha.
- **Tarjetas con bordes redondeados y divisores sutiles:** Contenedor de alojamiento con icono lineal de cama, título y **estrellas doradas**, badge verde suave (`#E6F4EA` / texto verde) para políticas destacadas, y grilla de 2 columnas (`Check in` / `Check out`).
- **Bloques semánticos claros:** Tarjeta de alerta en tono ámbar suave con icono de advertencia (`Importante`), bloque destacado `TOTAL A PAGAR` con fondo gris claro, y tarjeta dedicada de `Términos y condiciones`.

El rediseño propuesto toma esta base visual y la eleva con **secciones reales del paquete** (itinerario día por día, incluye/no incluye en 2 columnas, fotos optimizadas de Cloudinary, desglose financiero con descuento/anticipo y QR al paquete).

---

### 1.5 Tabla resumen de brechas críticas

| Área | Brecha actual | Impacto |
| --- | --- | --- |
| **Seguridad** | Endpoints `excel/:id` y `pdf/:id` sin `AdminGuard`; `pdf/:id` con `@SkipThrottle()`; sin sanitización anti-Formula Injection en Excel | Exposición de datos internos, vector de DoS en CPU/RAM y riesgo en hojas descargadas |
| **Diseño PDF** | Ignora hotel, fotos, itinerario, incluye/no incluye y desglose; 2 páginas fijas con recorte de texto; fuente `Helvetica` básica | Cotizaciones incompletas y aspecto genérico muy por debajo de `COTIZACIÓN EJEMPLO (1).pdf` |
| **Diseño y lógica Excel** | Monolito de 1,766 líneas; 2 configs en conflicto; sin fórmulas reales; locale `es-ES` vs. `es-MX`; datos de contacto hardcodeados | Difícil de mantener, poco útil para cotizar en vivo y visualmente pesado en RAM |
| **Rendimiento / Recursos** | Lectura de disco por request; sin `p-limit`; errores `error.message` expuestos; sin `ETag` ni caching HTTP | Picos innecesarios de CPU/I/O en servidor con recursos mínimos |

---

## 2. Arquitectura unificada del módulo `documents`

### 2.1 Pipeline unificado de exportación

```mermaid
flowchart LR
    REQ["HTTP GET /export/pdf o /export/excel"] --> SEC["JwtAuthGuard + RolesGuard + Throttle"]
    SEC --> LIM["p-limit (concurrencia max 1-2)"]
    LIM --> DATA["PackageExportDataPort + ContactInfoPort"]
    DATA --> SNAP["PackageExportDocument (Snapshot unico)"]
    SNAP --> CACHE{"ETag / Cache-Control coincide?"}
    CACHE -- "Si (304)" --> NOTMOD["304 Not Modified (0 CPU)"]
    CACHE -- "No" --> GEN["PdfGenerator / ExcelGenerator (Tokens compartidos)"]
    GEN --> STREAM["StreamableFile + Headers sanitizados"]
```

**Ventaja clave:** Ambos generadores (PDF y Excel) consumen **exactamente el mismo modelo de lectura (`PackageExportDocument`)** y el **mismo sistema de tokens de diseño** (`colors`, `branding`, `currency`, `terms`), garantizando coherencia total entre ambos formatos sin consultar TypeORM dentro de los generadores.

---

### 2.2 Estructura de carpetas del módulo

```text
src/modules/documents/
├── domain/
│   ├── models/
│   │   └── package-export.document.ts       # Contrato único agnóstico de formato (datos listos para render)
│   └── design/
│       └── document-design.tokens.ts        # Paleta, tipografía, radios, márgenes y textos base unificados
├── application/
│   ├── ports/
│   │   ├── package-export-data.port.ts      # Puerto de lectura hacia modules/packages
│   │   ├── remote-asset-fetcher.port.ts     # Descarga segura de imágenes con timeout/límite
│   │   └── pdf-renderer.port.ts             # Abstracción del motor PDF (permite cambiar de librería sin tocar dominio)
│   ├── builders/
│   │   └── package-export-document.builder.ts # Construye PackageExportDocument + filtra campos según audience ('client' | 'admin')
│   └── use-cases/
│       ├── export-package-pdf.use-case.ts
│       └── export-package-excel.use-case.ts
├── infrastructure/
│   ├── assets/
│   │   ├── brand-asset.cache.ts             # Carga logo.png y fuentes TTF una sola vez en OnModuleInit
│   │   └── cloudinary-url-optimizer.ts      # Aplica transformaciones en URL (w_800, q_auto:eco, f_jpg) sin usar CPU local
│   ├── pdf/
│   │   ├── pdfmake-quote.generator.ts       # Implementación de alta complejidad visual con pdfmake
│   │   ├── pdf-theme.styles.ts
│   │   └── components/                      # 1 archivo por bloque visual (< 150 líneas cada uno)
│   │       ├── header-cover.component.ts
│   │       ├── trip-summary-card.component.ts
│   │       ├── hotel-card.component.ts
│   │       ├── itinerary-timeline.component.ts
│   │       ├── inclusions-grid.component.ts
│   │       ├── pricing-breakdown.component.ts
│   │       └── terms-and-footer.component.ts
│   └── excel/
│       ├── excel-quote.generator.ts         # Orquesta Workbook + p-limit + sanitizeExcelCell
│       ├── excel-style.registry.ts          # Estilos cacheados reutilizables (evita duplicar objetos por celda)
│       ├── excel-sanitizer.util.ts          # Mitigación Formula Injection + sanitización de nombres de hoja/archivo
│       └── sheets/
│           ├── executive-summary.sheet.ts   # Hoja 1: Dashboard cotización con fórmulas reales
│           ├── itinerary-destinations.sheet.ts # Hoja 2: Itinerario + destinos con autoFilter y alturas dinámicas
│           ├── details-conditions.sheet.ts  # Hoja 3: Incluye, no incluye, requisitos y términos
│           └── internal-admin.sheet.ts      # Hoja 4 (solo audience: 'admin'): mayoristas y metadatos internos
└── presentation/
    └── controllers/
        └── package-documents.controller.ts  # Endpoints protegidos con Guards, Throttle, ETag y StreamableFile
```

---

### 2.3 Contrato único compartido (`PackageExportDocument`)

```ts
// src/modules/documents/domain/models/package-export.document.ts
export type ExportAudience = 'client' | 'admin';

export interface PackageExportDocument {
  meta: {
    packageId: string;
    code: string;
    generatedAt: Date;
    updatedAt: Date;
    audience: ExportAudience;
    clientName?: string;
    publicUrl: string; // Construido desde FRONTEND_URL validado
    templateVersion: string; // Para invalidar ETag al cambiar diseño
  };
  trip: {
    title: string;
    origin: string;
    startDate: Date;
    endDate: Date;
    durationDays: number;
    peopleCount?: number;
    destinations: Array<{ order: number; city: string; country: string; description?: string }>;
  };
  hotel?: {
    name: string;
    stars: number;
    isCustom: boolean;
    imageUrl?: string;
  };
  itinerary: Array<{ day: number; title: string; description: string }>;
  inclusions: {
    included: string[];
    excluded: string[];
    requirements: string[];
    notes: string[];
  };
  pricing: {
    currency: 'MXN' | 'USD';
    flightPrice?: number;
    lodgingPrice?: number;
    discountPercent: number;
    advancePayment?: number;
    totalPrice: number;
    pricePerPerson?: number;
    remainingBalance?: number;
  };
  media: {
    heroImageUrl?: string;
    galleryUrls: string[]; // Máximo 2-3 URLs optimizadas por Cloudinary
  };
  contact: {
    phone?: string;
    email?: string;
    whatsapp?: string;
    address?: string;
    website?: string;
  };
  wholesalers?: Array<{ name: string; productType: string; key: string }>; // Solo audience === 'admin'
}
```

> **Detalle de seguridad de negocio:** Los mayoristas asociados (`wholesalers`) solo se rellenan cuando `audience === 'admin'`. Si en el futuro se permite que clientes autenticados descarguen su cotización PDF/Excel de paquetes privados, **nunca se filtrarán precios de proveedor o mayoristas**.

---

## 3. Solución para PDF de alta complejidad visual (bajo CPU/RAM)

### 3.1 Comparativa de motores PDF bajo restricción de recursos

| Alternativa | RAM pico por render | Latencia / CPU | Complejidad de diseño posible | Paginación y saltos automáticos | Costo extra / Dependencias | Veredicto para Viadca |
| --- | --- | --- | --- | --- | --- | --- |
| **`pdfmake` (sobre PDFKit)** | **~30–60 MB** | **60–200 ms** (bajo) | **Alta** (tablas con bordes redondeados/canvas, columnas, SVG, QR, headers/footers por página, fuentes TTF) | **Automática** (`dontBreakRows`, `unbreakable`, `keepWithHeaderRows`) | \$0 (`pdfmake` puro JS, sin binarios) | **Recomendado (Principal)** |
| **`PDFKit` modular + `svg-to-pdfkit`** | **~15–40 MB** | **40–150 ms** (muy bajo) | **Media-Alta** (control absoluto al píxel, gradientes, vectores, streaming directo) | **Manual** (requiere motor propio de medición de `y` y `addPage`) | \$0 (`pdfkit` ya instalado) | **Alternativa válida** (más código de layout) |
| **`Typst` (binario Rust CLI)** | **~20–50 MB** | **30–100 ms** (muy bajo) | **Editorial / Revista** (grid, flexbox-like, tipografía avanzada, plantillas declarativas) | **Automática** de primer nivel | \$0 (binario único ~30 MB; requiere permiso de ejecución en hosting) | **Opción premium** si el hosting permite binario externo |
| **`@react-pdf/renderer`** | ~60–120 MB | 150–400 ms | Alta (JSX estilo Flexbox) | Automática | \$0, pero arrastra React + Yoga WASM al backend NestJS | No ideal en backend Nest puro |
| **`Puppeteer` / `Playwright` (Chromium)** | **250–500+ MB** | **1–3 s** (alto CPU) | HTML/CSS completo | Media (`break-inside: avoid`) | \$0 en licencia, pero **inviable** en instancia mínima (riesgo de OOM kill) | **Descartado** |
| **`wkhtmltopdf`** | 80–150 MB | 400–900 ms | HTML/CSS antiguo (WebKit viejo) | Limitada | Proyecto archivado/sin soporte y vulnerabilidades | **Descartado** |
| **Render en Frontend (`window.print()`)** | 0 MB en backend | 0 ms en backend | Alta (CSS Print) | Depende del navegador del usuario | Inconsistente entre Safari/Chrome/iOS | Solo como complemento, no reemplaza PDF oficial |

---

### 3.2 Motor recomendado: `pdfmake` (principal) vs. `PDFKit` modular / `Typst`

Para **subir la complejidad visual manteniendo el servidor ligero y estable**:

- **Opción recomendada #1 — `pdfmake`:**
  Internamente corre sobre `pdfkit`, pero añade un **motor declarativo de layout, tablas, columnas y paginación automática**.
  - Resuelve el mayor problema de `PdfService` actual: ya no hay que calcular `y += 35` manualmente ni cortar textos con `maxHeight = 450`.
  - Permite `unbreakable: true` en tarjetas (hotel, resumen financiero, día del itinerario) para que **nunca queden partidas a la mitad** entre dos páginas.
  - Soporta `header` y `footer` dinámicos (`(currentPage, pageCount) => ...`), `canvas` vectorial (tarjetas con esquinas redondeadas, badges tipo píldora, líneas divisorias, barras de acento), imágenes, `svg` y tipografía TTF personalizada (`Inter` / `Plus Jakarta Sans`).
  - Consume apenas ~30–60 MB durante el render y permite streaming vía `pdfDoc.pipe(...)` → `StreamableFile`.

- **Opción alternativa — `Typst` (si el servidor permite ejecutar un binario estático):**
  Si el hosting (VPS/Docker) permite incluir el binario de `typst` (~30 MB, sin daemon ni navegador), ofrece calidad tipográfica de **revista/folleto comercial** en archivos `.typ` declarativos compilados en ~50 ms y < 50 MB RAM. En PaaS restringidos donde no convenga depender de binarios nativos, **`pdfmake` es la apuesta más segura en Node.js puro**.

---

### 3.3 Sistema de diseño editorial propuesto

Inspirado en `COTIZACIÓN EJEMPLO (1).pdf` y elevado a nivel de propuesta comercial completa:

1. **Identidad tipográfica y paleta unificada (`DesignTokens`):**
   - Embeber fuentes TTF ligeras (ej. `Inter-Regular`, `Inter-SemiBold`, `Inter-Bold`, ~300 KB en RAM cacheadas al inicio) en reemplazo de `Helvetica`.
   - Paleta consistente con el Excel corporativo:
     - Primario: `#0F3D73`, Secundario: `#145A9C`, Acento suave: `#E8F1FD`
     - Semánticos: Éxito `#059669` / fondo `#ECFDF5` (badges/precios), Alerta `#D97706` / fondo `#FFFBEB`, Error/No incluye `#DC2626` / fondo `#FEF2F2`
     - Neutros: Texto `#1E293B`, Muted `#64748B`, Bordes `#CBD5E1`, Fondo tarjetas `#F8FAFC`.

2. **Arquitectura visual por bloques modulares (`components/*.component.ts`):**
   - **Header repetido (páginas 2+)** y **Banner de Portada (página 1):** Logo corporativo cacheado, folio/código del paquete (`#codigoUrl`), fecha formateada en `es-MX`, nombre del cliente (`Preparado para: ...`) y estado de vigencia.
   - **Hero Visual + Resumen Ejecutivo (2 columnas):**
     - Foto principal del paquete (si existe) con bordes redondeados y badge de duración (`X días / Y noches`).
     - Grilla de metadatos con iconos SVG vectoriales: Origen, Destinos (`Ciudad, País • ...`), Fecha de salida, Fecha de regreso, Capacidad (`N personas`).
   - **Tarjeta de Alojamiento (`hotel-card.component.ts`):**
     - Foto del hotel (miniatura optimizada) a la izquierda + Nombre, estrellas vectoriales doradas (`★` dibujadas como SVG para que nunca fallen por fuente), etiqueta de categoría y badge de régimen/nota destacada.
   - **Resumen Financiero Destacado (`pricing-breakdown.component.ts`):**
     - Tabla limpia con desglose condicional: Vuelo, Hospedaje, Descuento aplicado (`-X%`), Precio por persona, Anticipo requerido y Saldo pendiente.
     - Bloque protagonista `TOTAL A PAGAR` con fondo `#E8F1FD`, borde `#145A9C` y tipografía tabular.
   - **Timeline de Itinerario (`itinerary-timeline.component.ts`):**
     - Cada día se renderiza como una fila/tarjeta con indicador circular (`Día 1`, `Día 2`...), línea vertical conectora en `canvas` y descripción con `unbreakable: true` para saltos limpios entre páginas.
   - **Matriz "Qué incluye / Qué no incluye" en 2 columnas (`inclusions-grid.component.ts`):**
     - Columna izquierda con icono SVG check verde (`✓`) y columna derecha con icono SVG cruz roja (`✗`), procesando listas separadas por salto de línea.
   - **Requisitos, Notas, Código QR y Términos (`terms-and-footer.component.ts`):**
     - Bloque de advertencia ámbar (`Importante`), requisitos en viñetas sin recorte de altura, **código QR nativo** (en `pdfmake` viene integrado o con SVG ligero) apuntando a `${FRONTEND_URL}/paquetes/${codigoUrl}` para ver fotos/mapa interactivo en la web, y términos desde configuración (corrigiendo el `"Viadca, , , , Mexico.."`).
   - **Footer corporativo en todas las páginas:** Datos dinámicos obtenidos de `ContactInfoPort` (teléfono, correo, WhatsApp, web) a la izquierda + `Página X de Y` a la derecha.

---

### 3.4 Optimización de imágenes y assets sin consumir CPU del servidor

Descifrar y redimensionar fotos de varios megabytes en Node.js (con `sharp` o `canvas`) consume picos de RAM y CPU que pueden tumbar un servidor pequeño. La estrategia de **costo \$0 en CPU** aprovecha **Cloudinary** (que ya está en uso):

1. **Transformaciones en URL antes de descargar:**
   - Para foto Hero en PDF: insertar `f_jpg,q_auto:eco,w_800,h_420,c_fill` en la URL de Cloudinary (`~35–60 KB` por imagen en lugar de `3–5 MB`).
   - Para miniatura de hotel o galería (máximo 2–3 imágenes por PDF): `f_jpg,q_auto:eco,w_400,h_280,c_fill` (`~15–25 KB`).
   - Formato explícito `f_jpg` / `f_png` evita que Cloudinary entregue `.webp` o `.avif` (formatos que `PDFKit`/`pdfmake` y `ExcelJS` **no soportan**).
2. **Descarga paralela acotada y resiliente:**
   - Timeout corto por imagen (ej. `3,000 ms` con `AbortController`), límite máximo de `1 MB` por asset y dominio validado (anti-SSRF).
   - Si una imagen falla o tarda, el generador **degrada elegantemente** omitiendo la foto o mostrando un recuadro con icono neutro, sin abortar la cotización.
3. **Pre-carga de assets locales en RAM (`OnModuleInit`):**
   - `logo.png` (45 KB) y las fuentes TTF (~300 KB) se leen **una única vez al arrancar la aplicación**, eliminando `fs.existsSync` y `fs.readFileSync` de cada petición HTTP.

---

### 3.5 Ejemplo de implementación modular (`buildHotelCard` + `PackagePdfGenerator`)

```ts
// src/modules/documents/infrastructure/pdf/components/hotel-card.component.ts
import type { Content } from 'pdfmake/interfaces';
import { DESIGN_TOKENS } from '../../../domain/design/document-design.tokens';
import type { PackageExportDocument } from '../../../domain/models/package-export.document';

export function buildHotelCard(
  hotel: NonNullable<PackageExportDocument['hotel']>,
  hotelImageDataUri?: string,
): Content {
  const starSvg = (filled: boolean) =>
    `<svg width="11" height="11" viewBox="0 0 24 24"><path fill="${
      filled ? DESIGN_TOKENS.colors.gold : DESIGN_TOKENS.colors.border
    }" d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"/></svg>`;

  const starsRow: Content = {
    columns: Array.from({ length: 5 }, (_, idx) => ({
      svg: starSvg(idx < hotel.stars),
      width: 13,
    })),
    margin: [0, 2, 0, 6],
  };

  return {
    unbreakable: true, // Evita cortar la tarjeta entre páginas automáticamente
    margin: [0, 0, 0, 12],
    table: {
      widths: hotelImageDataUri ? [96, '*'] : ['*'],
      body: [[
        ...(hotelImageDataUri
          ? [{ image: hotelImageDataUri, width: 90, height: 68, margin: [6, 6, 0, 6] as [number, number, number, number] }]
          : []),
        {
          margin: [8, 8, 8, 8],
          stack: [
            { text: 'ALOJAMIENTO SELECCIONADO', style: 'overline' },
            { text: hotel.name, style: 'cardTitle', margin: [0, 2, 0, 2] },
            starsRow,
            { text: hotel.isCustom ? 'Alojamiento personalizado' : 'Categoría verificada', style: 'mutedSmall' },
          ],
        },
      ]],
    },
    layout: {
      hLineWidth: () => 0.8,
      vLineWidth: () => 0.8,
      hLineColor: () => DESIGN_TOKENS.colors.border,
      vLineColor: () => DESIGN_TOKENS.colors.border,
      fillColor: () => DESIGN_TOKENS.colors.surface,
    },
  };
}
```

---

## 4. Solución para Excel de alta complejidad visual y funcional

### 4.1 Enfoque recomendado: `ExcelJS` modular + formatos condicionales

- **¿Plantilla `.xlsx` pre-diseñada o construcción programática con `ExcelJS`?**
  Aunque en teoría cargar un `.xlsx` plantilla suena atractivo, **`ExcelJS` tiene limitaciones conocidas al re-guardar archivos con gráficos o formas complejas** (a menudo corrompe o elimina charts/shapes al escribir el buffer).
- **Decisión recomendada:** Mantener `ExcelJS` (ya instalado, sin dependencias extra) refactorizado en **4 hojas limpias y modulares** con **estilos cacheados**, **fórmulas dinámicas de Excel**, **formatos condicionales nativos (`dataBar` / semáforos)** e **imágenes ligeras cacheadas/optimizadas**. Si en el futuro se exigieran gráficos nativos complejos de Excel, la interfaz `ExcelGenerator` permitiría sustituir el motor por `xlsx-template` sin tocar el resto del sistema.

---

### 4.2 Diseño multi-hoja propuesto (3 hojas cliente + 1 hoja admin)

| Hoja | Propósito y contenido | Elementos de diseño avanzado |
| --- | --- | --- |
| **1. `Resumen Cotización`** | Portada ejecutiva y calculadora comercial lista para enviar o imprimir en 1 página (`fitToWidth: 1`) | Banner superior con logo cacheado y folio; 4 tarjetas KPI horizontales (Duración, Personas, Precio/Persona, Total); bloque cliente y vigencia; tarjeta resumen del hotel con estrellas; **tabla financiera con fórmulas reales**; bloque de contacto dinámico desde `ContactInfoPort` y enlace directo al paquete web. |
| **2. `Itinerario y Destinos`** | Tabla estructurada de destinos (orden, ciudad, país, descripción) + itinerario día por día | Encabezado fijo (`views: [{ state: 'frozen', ySplit: 4 }]`), `autoFilter` en columnas, *zebra striping* suave, `wrapText: true` con cálculo preciso de altura de fila (sin texto cortado) y `printTitlesRow` para repetir cabeceras al imprimir. |
| **3. `Detalles y Condiciones`** | Comparativa paralela `Qué Incluye` vs. `Qué No Incluye` + `Requisitos` + `Notas` + `Términos` | Diseño de 2 columnas paralelas con encabezados verde/rojo suaves, viñetas limpias, recuadro ámbar de aviso importante y área de impresión configurada en tamaño Carta (`paperSize: 1`, no `A4` como en el `template.config.ts` actual). |
| **4. `Desglose Interno`** *(solo `audience: 'admin'`)* | Datos operativos para el equipo de Viadca | Tabla de mayoristas asociados (`nombre`, `tipo_producto`, `clave`), estado (`activo`/`favorito`), tipo de acceso y fechas de auditoría. **Se omite por completo** en exportaciones para cliente. |

---

### 4.3 Mejoras técnicas clave (fórmulas, estilos cacheados y seguridad)

1. **Fórmulas reales y `numFmt` en lugar de strings formateados:**
   - Guardar los montos como **números** con formato `"[$$-80A]#,##0.00"` (MXN) o `"[$$-409]#,##0.00"` (USD) en `es-MX`, unificando la moneda con el PDF.
   - Si el agente cambia el número de personas, el descuento o el anticipo en el Excel descargado, Excel recalcula automáticamente `Subtotal`, `Descuento ($)`, `Total a Pagar`, `Precio por Persona` y `Saldo Pendiente`.
2. **Mitigación de Formula Injection (OWASP):**
   - Toda cadena proveniente de BD o query param (`clienteName`, `titulo`, `notas`, `descripcion`) pasa por `sanitizeExcelCell(value)` antes de asignarse a `cell.value`: si empieza por `=`, `+`, `-`, `@`, `\t` o `\r`, se prefija con `'` (comilla simple) para que Excel lo trate estrictamente como texto literal.
3. **Registro de estilos cacheado (`excel-style.registry.ts`):**
   - En lugar de reconstruir objetos de fuente, relleno y borde en cada iteración (lo que hoy infla las ~290 líneas de `getStyles()` y genera miles de objetos en heap), se instancian **una sola vez** estilos inmutables compartidos (`STYLE_HEADER`, `STYLE_CURRENCY`, `STYLE_CARD_LABEL`, etc.), reduciendo consumo de memoria y tiempo de serialización `writeBuffer`.
4. **Cálculo realista de altura de filas:**
   - Reemplazar la estimación fija por una función que considere ancho real de columna en caracteres, saltos de línea explícitos (`\n`) y margen inferior, evitando filas demasiado altas o texto recortado al abrir en LibreOffice/Excel.
5. **Limpieza de código roto y duplicado:**
   - Eliminar `template.config.ts` duplicado, `addSimpleChart()` (stub vacío), `generatePDF()` (que devolvía un `.xlsx`) y `DEFAULT_CONTACT` hardcodeado.

---

### 4.4 Ejemplo: sanitización y bloque financiero con fórmulas reales

```ts
// src/modules/documents/infrastructure/excel/excel-sanitizer.util.ts
const FORMULA_PREFIX = /^[=+\-@\t\r]/;

export function sanitizeExcelCell(value: string | null | undefined): string {
  if (!value) return '';
  const normalized = value.replace(/\r\n/g, '\n').trim();
  return FORMULA_PREFIX.test(normalized) ? `'${normalized}` : normalized;
}
```

```ts
// Extracto conceptual en executive-summary.sheet.ts
const CURRENCY_FMT = currency === 'USD' ? '"USD "$#,##0.00' : '"MXN "$#,##0.00';

// Celdas base numéricas (editables por el agente en Excel)
sheet.getCell('C14').value = pricing.flightPrice ?? 0;
sheet.getCell('C15').value = pricing.lodgingPrice ?? 0;
sheet.getCell('C16').value = (pricing.discountPercent ?? 0) / 100; // ej. 0.10
sheet.getCell('C16').numFmt = '0.0%';

// Subtotal = Vuelo + Hospedaje (o Total base si no se desglosa)
sheet.getCell('C17').value = { formula: 'SUM(C14:C15)', result: subtotalBase };
// Total neto tras descuento
sheet.getCell('C18').value = { formula: 'C17*(1-C16)', result: pricing.totalPrice };
// Precio por persona protegido contra división por cero
sheet.getCell('C19').value = {
  formula: 'IF(C10>0,C18/C10,0)',
  result: pricing.pricePerPerson ?? pricing.totalPrice,
};

for (const ref of ['C14', 'C15', 'C17', 'C18', 'C19']) {
  sheet.getCell(ref).numFmt = CURRENCY_FMT;
}
```

---

## 5. Seguridad, rendimiento y presupuesto de recursos (costo \$0)

### 5.1 Control de acceso, throttling y transporte

1. **Protección obligatoria de rutas:**
   - Aplicar `@UseGuards(JwtAuthGuard, RolesGuard)` + `@Roles(UserRole.ADMIN)` en los endpoints de exportación administrativa (y si en el futuro se habilita descarga en paquetes privados para clientes, usar un caso de uso con `PackageAccessPolicy` y `audience: 'client'`).
   - **Eliminar `@SkipThrottle()`** de `pdf/:id` y aplicar un límite específico por usuario/IP (ej. `@Throttle({ default: { limit: 12, ttl: 60_000 } })`), evitando ataques de agotamiento de CPU.
2. **Semáforo ligero compartido (`p-limit`):**
   - En lugar del `QueueInterceptor` global, inyectar un limitador compartido (`p-limit(2)` o `p-limit(1)` en servidores de 1 vCPU) únicamente en `ExportPackagePdfUseCase` y `ExportPackageExcelUseCase`, con timeout de espera para responder `503 Service Unavailable` (`Retry-After: 5`) si hay demasiadas exportaciones simultáneas en curso.
3. **Entrega limpia con `StreamableFile` y headers seguros:**
   - Eliminar `@Res() res: Response` y `res.end(buffer)`. Usar `@Res({ passthrough: true })` + `return new StreamableFile(streamOrBuffer)` para integrarse con `AllExceptionsFilter` y nunca filtrar `error.message` en HTTP 500.
   - Sanitizar el parámetro opcional `cliente` antes de construir `Content-Disposition` (eliminar `\r`, `\n`, `"`, `/`, `\`) para evitar *HTTP header injection*.

---

### 5.2 Caché inteligente sin Redis (`ETag` + disco `/tmp` opcional)

Para ahorrar CPU sin gastar RAM valiosa ni contratar servicios externos:

1. **Validación condicional HTTP (`ETag` + `304 Not Modified`):**
   - Calcular un hash corto SHA-256 usando `(package.id, package.updatedAt, clienteName, audience, TEMPLATE_VERSION)` antes de invocar a `pdfmake` o `ExcelJS`.
   - Si el cliente envía `If-None-Match` coincidente, responder **`304 Not Modified` en < 5 ms y ~0 KB extra de RAM**.
   - Añadir `Cache-Control: private, max-age=300`.
2. **Caché LRU en disco `/tmp` (opcional si el hosting tiene almacenamiento efímero):**
   - Guardar los últimos ~30–50 archivos generados por su hash `ETag` en `/tmp/viadca-exports/` (aprox. 5–10 MB en disco, **0 MB en RAM**), sirviéndolos con `fs.createReadStream()` + `StreamableFile` cuando un mismo enlace se descarga repetidamente en pocos minutos.

---

### 5.3 Presupuesto estimado de RAM y CPU por exportación

| Escenario (1 instancia mínima) | RAM pico estimada | Tiempo estimado | Notas operativas |
| --- | --- | --- | --- |
| **PDF con `pdfmake` (3–4 págs, logo + 2 fotos Cloudinary `w_800`)** | ~35–55 MB | 120–280 ms | Descarga de 2 fotos en paralelo (`< 120 KB` total) + render streaming |
| **Excel con `ExcelJS` (4 hojas + fórmulas + logo cacheado)** | ~20–40 MB | 80–200 ms | Estilos cacheados evitan picos de GC; 1 sola lectura de logo al inicio |
| **Petición repetida con `ETag` (o hit en `/tmp`)** | < 2 MB | 3–15 ms | Sin invocación de motor PDF/Excel |
| **2 exportaciones simultáneas (`p-limit(2)`)** | < 100 MB pico | < 500 ms | Protege el proceso Node.js frente a OOM en servidores de 512 MB–1 GB RAM |

---

## 6. Plan de implementación paso a paso

Para evitar reescrituras riesgosas (*Big Bang*) y mantener el servicio operativo en producción con presupuesto \$0 adicional, la refactorización del módulo de exportación se ejecutará en **6 fases incrementales** siguiendo el patrón **Strangler Fig**: el código nuevo convive con el actual detrás de un *feature flag* hasta pasar todas las validaciones visuales, funcionales y de consumo de RAM.

---

### 6.1 Metodología y reglas de trabajo

1. **Una fase = una rama y un PR acotado:** Cada fase se desarrolla en su propia rama (`fix/export-phase-*`, `feat/export-phase-*`, `chore/export-phase-*`), facilitando revisiones rápidas y *rollbacks* limpios sin afectar el resto del repositorio.
2. **Convivencia sin *breaking changes* (Strangler Fig + Feature Flag gratuito):**
   - Se mantienen exactamente las rutas actuales (`GET /admin/paquetes/pdf/:id` y `GET /admin/paquetes/excel/:id`).
   - Durante las Fases 3 y 4, los nuevos generadores se activan mediante variables de entorno (`EXPORT_PDF_V2=true`, `EXPORT_EXCEL_V2=true`) o mediante query param de prueba (`?v=2` para QA en staging/local), dejando la versión actual como respaldo instantáneo.
3. **Separación en Git:** Cuando se muevan o renombren archivos existentes, usar `git mv` en un commit separado de los cambios de lógica para preservar el historial (`git blame`).
4. **Set fijo de 3 paquetes de prueba para validación visual:** Antes de aprobar cualquier fase con cambios de diseño (Fases 3 y 4), el resultado se inspecciona manualmente en un lector PDF y en Excel/LibreOffice usando siempre los mismos 3 casos:
   - **Caso A — Mínimo:** Paquete sin hotel, sin fotos y sin itinerario (valida que no queden bloques vacíos ni errores por `null`).
   - **Caso B — Estándar completo (MXN):** Paquete típico con hotel, estrellas, fotos en Cloudinary, 5 días de itinerario, incluye/no incluye y descuento.
   - **Caso C — Estrés / Edge Cases (USD):** Itinerario extenso (10+ días), requisitos y notas largas (paginación múltiple), y textos iniciando con `=`, `+`, `@` y caracteres especiales (tildes, `ñ`).
5. **Puerta de salida (*Definition of Done*) obligatoria por fase:**
   - `pnpm run build` y `pnpm run lint` en verde sin errores nuevos.
   - Tests unitarios de la fase pasando.
   - Validación manual con los 3 paquetes de prueba (cuando aplique salida visual).
   - Medición de memoria (`process.memoryUsage().rss` y `heapUsed`) disparando 2 descargas simultáneas en entorno local para confirmar que no hay fugas ni picos fuera de presupuesto.
6. **Restricción de costo \$0 en todas las fases:** Prohibido introducir Redis, BullMQ, Puppeteer/Chromium o servicios externos de pago en ningún paso.

---

### 6.2 Flujo visual entre fases y puntos de control

```mermaid
flowchart LR
    F0["Fase 0: Definicion visual y textos legales"] --> F1["Fase 1: Seguridad y bugs criticos"]
    F1 --> F2["Fase 2: Contrato unico modules/documents"]
    F2 --> F3["Fase 3: Motor PDF editorial pdfmake (EXPORT_PDF_V2)"]
    F3 --> F4["Fase 4: Motor Excel multi-hoja y formulas (EXPORT_EXCEL_V2)"]
    F4 --> F5["Fase 5: p-limit, ETag/304 y retiro de legacy"]
```

---

### 6.3 Detalle operativo y checklist por fase (Fases 0 a 5)

| Fase | Rama sugerida | Objetivo principal | Depende de | Criterio de salida |
| --- | --- | --- | --- | --- |
| **Fase 0** | *(sin código)* | Cerrar diseño, tipografía y textos legales | — | Assets y 3 paquetes de prueba definidos |
| **Fase 1** | `fix/export-phase-1-security` | Cerrar brechas de seguridad y errores rotos | Fase 0 | Rutas protegidas, sin `error.message` expuesto |
| **Fase 2** | `feat/export-phase-2-documents-contract` | Crear contrato único `PackageExportDocument` y puertos | Fase 1 | `documents/` desacoplado de TypeORM + unit tests |
| **Fase 3** | `feat/export-phase-3-pdfmake` | Implementar PDF editorial con `pdfmake` bajo flag | Fase 2 | 3 casos validados visualmente y pico RAM < 60 MB |
| **Fase 4** | `feat/export-phase-4-excel-redesign` | Implementar Excel de 4 hojas + fórmulas bajo flag | Fase 2 (o 3) | Fórmulas vivas, sanitización anti-SQL/Formula Injection |
| **Fase 5** | `chore/export-phase-5-perf-cleanup` | Concurrencia `p-limit`, `ETag/304` y limpieza legacy | Fases 3 y 4 | v2 por defecto, `src/pdf` y `src/excel` eliminados |

#### Fase 0 — Preparación y definición visual *(sin cambios de código)*
- [ ] Elegir la familia tipográfica TTF ligera (recomendada: `Inter` o `Plus Jakarta Sans` en variantes Regular, SemiBold y Bold) para embeber en PDF.
- [ ] Redactar los textos legales definitivos de cotización/términos (corrigiendo `"Viadca, , , , Mexico.."` y duplicados de `src/pdf/pdf.service.ts:205`).
- [ ] Confirmar con negocio si el Excel administrativo incluirá la 4.ª hoja `Desglose Interno` (mayoristas y auditoría) y validar los campos mostrados al cliente.
- [ ] Seleccionar los IDs de los **3 paquetes reales de prueba** (Mínimo, Estándar MXN, Estrés USD) en base de datos de desarrollo/staging.

#### Fase 1 — Seguridad y correcciones inmediatas (`fix/export-phase-1-security`)
- [ ] Confirmar previamente con el frontend que las peticiones a `/admin/paquetes/excel/:id` y `/admin/paquetes/pdf/:id` ya envían la cookie `access_token` o el header `Authorization: Bearer`.
- [ ] Proteger `GET /admin/paquetes/excel/:id` y `GET /admin/paquetes/pdf/:id` en `src/paquetes/paquetes.controller.ts` con `@UseGuards(AdminGuard)`.
- [ ] Eliminar `@SkipThrottle()` de `GET /admin/paquetes/pdf/:id` y aplicar `@Throttle({ default: { limit: 12, ttl: 60_000 } })` en ambos endpoints.
- [ ] Reemplazar `@Res() res: Response` por `@Res({ passthrough: true })` + `StreamableFile`, sanitizando `cliente` en `Content-Disposition` y eliminando `error.message` de las respuestas HTTP 500.
- [ ] En `src/pdf/pdf.service.ts`, corregir el bloque incompleto `// Ubicación (Origen)` (líneas 138–140) y limpiar los textos rotos/duplicados de términos (línea 205).
- [ ] En `src/excel/templates/paquete-excel.template.ts`, eliminar los métodos rotos `addSimpleChart()` (línea 1307) y `generatePDF()` (línea 1315).

#### Fase 2 — Contrato único y desacoplamiento (`feat/export-phase-2-documents-contract`)
- [ ] Crear la estructura base `src/modules/documents/{domain,application,infrastructure,presentation}/`.
- [ ] Definir `PackageExportDocument` (con `audience: 'client' | 'admin'`), `DesignTokens`, `PackageExportDataPort` y `PdfRendererPort`.
- [ ] Implementar `BrandAssetCache` (`OnModuleInit`) para cargar `logo.png` y fuentes TTF en memoria una sola vez al iniciar la aplicación.
- [ ] Implementar `CloudinaryUrlOptimizer` (`f_jpg,q_auto:eco,w_800,c_fill` para hero y `w_400,h_280,c_fill` para hotel/galería) y `RemoteAssetFetcher` con timeout (`3,000 ms`), límite de `1 MB` y validación anti-SSRF.
- [ ] Unificar formateo monetario y fechas al locale `es-MX` y obtener contacto corporativo mediante `ContactInfoPort` y `publicUrl` desde `FRONTEND_URL`.
- [ ] Escribir tests unitarios para `PackageExportDocumentBuilder` (verificando que `wholesalers` nunca se incluye con `audience: 'client'`) y `CloudinaryUrlOptimizer`.

#### Fase 3 — Nuevo motor PDF editorial (`feat/export-phase-3-pdfmake`)
- [ ] Instalar `pdfmake` y `@types/pdfmake`, y ubicar las fuentes TTF en `src/assets/fonts/` verificando que `nest-cli.json` copie `assets/**/*` a `dist/`.
- [ ] Implementar `PdfmakeQuoteGenerator` y los 7 componentes visuales (`header-cover`, `trip-summary`, `hotel-card`, `itinerary-timeline`, `inclusions-grid`, `pricing-breakdown`, `terms-and-footer`).
- [ ] Integrar código QR apuntando a `meta.publicUrl` y manejo de *fallback* silencioso si alguna imagen de Cloudinary falla o excede el timeout.
- [ ] Conectar detrás de `EXPORT_PDF_V2=true` (o `?v=2`) en el controlador.
- [ ] Probar visualmente con los 3 paquetes de prueba (paginación limpia, `unbreakable`, estrellas SVG, pie `Página X de Y`) y verificar pico de RAM < 60 MB.

#### Fase 4 — Nuevo motor Excel multi-hoja y fórmulas (`feat/export-phase-4-excel-redesign`)
- [ ] Crear `ExcelStyleRegistry` (instancias de estilo cacheadas) y `sanitizeExcelCell()` (prefijo `'` ante `=`, `+`, `-`, `@`, `\t`, `\r`).
- [ ] Implementar las 4 hojas modulares: `Resumen Cotización`, `Itinerario y Destinos`, `Detalles y Condiciones` y `Desglose Interno` (condicional a `audience === 'admin'`).
- [ ] Configurar valores numéricos reales, `numFmt` (`es-MX`), fórmulas (`SUM`, descuento, precio por persona, saldo pendiente), `freeze panes`, `autoFilter` y `pageSetup` en tamaño Carta (`paperSize: 1`, `fitToWidth: 1`).
- [ ] Conectar detrás de `EXPORT_EXCEL_V2=true` (o `?v=2`) y escribir tests unitarios para `sanitizeExcelCell()`, fórmulas y cálculo de altura de filas.
- [ ] Abrir los 3 paquetes en Excel y LibreOffice verificando que las fórmulas recalculan al editar personas/descuento y que cadenas como `=1+1` se muestran como texto literal.

#### Fase 5 — Concurrencia, caché `ETag` y limpieza final (`chore/export-phase-5-perf-cleanup`)
- [ ] Integrar `p-limit` (`1–2` renders simultáneos compartidos entre PDF y Excel) con respuesta controlada `503 Service Unavailable` + `Retry-After` ante saturación.
- [ ] Implementar cálculo de `ETag` + `304 Not Modified` y `Cache-Control: private, max-age=300` (y caché LRU opcional en `/tmp` si el hosting lo soporta).
- [ ] Activar `v2` por defecto en producción/staging y monitorear durante 1 semana sin errores 500 ni picos de memoria.
- [ ] Eliminar el código legacy (`src/pdf/`, `src/excel/`, `PaqueteExcelTemplate`, `src/excel/config/template.config.ts`) y retirar `COTIZACIÓN EJEMPLO (1).pdf` del build (`dist/assets/`).
- [ ] Actualizar `README.md` documentando los endpoints protegidos, variables nuevas (`EXPORT_PDF_V2`, `EXPORT_EXCEL_V2`) y dependencias.

---

### 6.4 Impacto en frontend y estrategia de rollback

| Fase | ¿Requiere cambio en Frontend? | Riesgo | Cómo hacer rollback |
| --- | --- | --- | --- |
| **Fase 0** | No | Nulo | No aplica (solo definiciones) |
| **Fase 1** | Solo verificar que la descarga envíe sesión (`cookie`/Bearer) | Medio (si alguna pantalla pública llamaba `/admin/paquetes/{pdf,excel}`) | Revertir PR de Fase 1 o habilitar endpoint público separado con `OptionalAuth` + `audience: 'client'` |
| **Fase 2** | No | Bajo (código nuevo en paralelo sin tráfico aún) | No activar el nuevo módulo en `AppModule` |
| **Fase 3** | No (opcional `?v=2` en QA) | Bajo (protegido por *feature flag*) | Cambiar `EXPORT_PDF_V2=false` en variables de entorno (instantáneo, sin redeploy de código) |
| **Fase 4** | No (opcional `?v=2` en QA) | Bajo (protegido por *feature flag*) | Cambiar `EXPORT_EXCEL_V2=false` en variables de entorno |
| **Fase 5** | No | Bajo (solo si el frontend no maneja `304` o `503`) | Desactivar `ETag` / ajustar límite de `p-limit`; restaurar legacy vía revert del PR final si fuera crítico |
