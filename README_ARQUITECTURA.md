# Auditoría Arquitectónica y Propuesta de Refactorización — Viadca Back v1

> **Resumen ejecutivo:** `viadca-backv1` es actualmente un **monolito plano orientado a carpetas técnicas**, con un modelo de dominio anémico fuertemente acoplado a TypeORM, Express y NestJS. Aunque el sistema funciona y resuelve las necesidades actuales del negocio, su estructura actual **no es modular, desaprovecha los recursos limitados del servidor y no cumple con Clean Architecture** ni con los principios SOLID (especialmente SRP y DIP).

> [!IMPORTANT]
> **Restricción de infraestructura y presupuesto (\$0 adicional):** Esta propuesta está diseñada para correr en **una sola instancia con CPU y RAM mínimos** usando exclusivamente **Node.js + MySQL 8** (sin añadir servicios externos de pago ni brokers adicionales como Redis/BullMQ). Toda la gestión de caché y concurrencia se abstrae detrás de puertos (`CachePort`, `TaskQueuePort`) para mantener el diseño limpio hoy y permitir cambiar de adaptador en el futuro sin reescribir el dominio si el proyecto crece.

Este documento presenta un **diagnóstico técnico basado en evidencia directa del repositorio** y una **propuesta detallada de arquitectura objetivo (Modular Monolith + Clean Architecture / Hexagonal)** con ejemplos concretos, justificación de cada mejora y un roadmap de migración incremental sin detener el negocio.

> [!NOTE]
> **Estado a 18 de diciembre de 2026 — la Fase 0 está terminada.**
> El diagnóstico (secciones 1 y 2) describe el punto de partida y se conserva como registro histórico; la columna «Hoy» de la sección 1 dice qué cambió. La propuesta (secciones 3 a 5) sigue siendo **propuesta, no estado actual**: salvo `src/core/` y `src/database/`, la estructura de carpetas no se ha tocado. El plan vigente es la [sección 6](#6-plan-de-migración-incremental-roadmap-por-fases), reescrita con lo aprendido al ejecutar la Fase 0.

---

## 📑 Tabla de contenido

1. [Métricas del estado actual](#1-métricas-del-estado-actual)
2. [Diagnóstico detallado del estado actual](#2-diagnóstico-detallado-del-estado-actual)
   - [2.1 Violaciones a Clean Architecture](#21-violaciones-a-clean-architecture)
   - [2.2 Problemas de modularidad y cohesión](#22-problemas-de-modularidad-y-cohesión)
   - [2.3 Problemas de escalabilidad y resiliencia](#23-problemas-de-escalabilidad-y-resiliencia)
   - [2.4 Seguridad, calidad y brechas con la documentación](#24-seguridad-calidad-y-brechas-con-la-documentación)
   - [2.5 Mapa actual de acoplamiento](#25-mapa-actual-de-acoplamiento)
   - [2.6 Complejidad de las consultas](#26-complejidad-de-las-consultas)
3. [Arquitectura objetivo propuesta](#3-arquitectura-objetivo-propuesta)
   - [3.1 Por qué Modular Monolith + Clean Architecture](#31-por-qué-modular-monolith--clean-architecture)
   - [3.2 Capas y Regla de Dependencia](#32-capas-y-regla-de-dependencia)
   - [3.3 Estructura de carpetas propuesta](#33-estructura-de-carpetas-propuesta)
   - [3.4 Reglas estrictas por capa](#34-reglas-estrictas-por-capa)
   - [3.5 Ejemplos concretos: Antes vs. Después](#35-ejemplos-concretos-antes-vs-después)
4. [Catálogo detallado de mejoras y su justificación](#4-catálogo-detallado-de-mejoras-y-su-justificación)
   - [4.1 Estructura y modularidad](#41-estructura-y-modularidad)
   - [4.2 Clean Architecture y diseño de dominio](#42-clean-architecture-y-diseño-de-dominio)
   - [4.3 Descomposición de God Classes](#43-descomposición-de-god-classes)
   - [4.4 Escalabilidad y resiliencia](#44-escalabilidad-y-resiliencia-optimizado-para-costo-0-y-bajo-cpuram)
   - [4.5 Base de datos y configuración](#45-base-de-datos-y-configuración)
   - [4.6 Seguridad y contratos API](#46-seguridad-y-contratos-api)
   - [4.7 Observabilidad, calidad de código y testing](#47-observabilidad-calidad-de-código-y-testing)
   - [4.8 Convenciones y documentación](#48-convenciones-y-documentación)
5. [Propuesta de renombramiento de carpetas y componentes](#5-propuesta-de-renombramiento-de-carpetas-y-componentes)
   - [5.1 Convenciones de nombrado propuestas](#51-convenciones-de-nombrado-propuestas)
   - [5.2 Renombramiento de carpetas (Antes → Después)](#52-renombramiento-de-carpetas-antes--después)
   - [5.3 Renombramiento de componentes, archivos y símbolos](#53-renombramiento-de-componentes-archivos-y-símbolos)
   - [5.4 Nota de compatibilidad al renombrar (cero breaking changes)](#54-nota-de-compatibilidad-al-renombrar-cero-breaking-changes)
6. [Plan de migración incremental (Roadmap por fases)](#6-plan-de-migración-incremental-roadmap-por-fases)
   - [Fase 0 — Estabilización y seguridad ✅](#fase-0--estabilización-y-seguridad-)
   - [Fase 1 — Reestructuración de la base de datos 🔜](#fase-1--reestructuración-de-la-base-de-datos-)
   - [Fase 2 — Fundaciones y fronteras](#fase-2--fundaciones-y-fronteras)
   - [Fase 3 — Módulos piloto](#fase-3--módulos-piloto)
   - [Fase 4 — Descomposición del core](#fase-4--descomposición-del-core)
   - [Fase 5 — Concurrencia y recursos](#fase-5--concurrencia-y-recursos)
7. [Herramientas y librerías recomendadas](#7-herramientas-y-librerías-recomendadas)
8. [Reseñas de Google](#8-reseñas-de-google)

---

## 1. Métricas del estado actual

Medidas sobre el repositorio, no estimadas. La columna «Hoy» corresponde al
estado tras la Fase 5, no al de la Fase 0: las filas que ninguna fase ha tocado
lo dicen en su propia lectura.

| Indicador | Al auditar | Hoy | Lectura |
| --- | --- | --- | --- |
| Archivos fuente en `src/` | 83 `.ts` (~10,411 líneas) | **135 `.ts` (14,047 líneas)** | Más archivos y más líneas, y es lo esperado: descomponer dos archivos de 1,400 y 1,767 líneas en veinte produce más archivos y añade las cabeceras de cada uno. Lo que bajó es el tamaño del archivo típico, que es lo que se quería. |
| Archivo más grande | `paquete-excel.template.ts` (1,766) | **`usuarios.service.ts` (495)** | La plantilla de Excel pasó de 1,767 a **203** repartida en ocho módulos. El mayor de todo `src/` es ahora un tercio de lo que medía el peor, y es un servicio que nadie ha tocado aún. |
| Servicio principal | `paquetes.service.ts` (1,558, 10 dependencias) | **191** | De 1,416 a 191: solo ciclo de vida (`softDelete`, `restore`, `hardDelete`, `createImage`). El resto salió a los ocho servicios de `paquetes/application/`. |
| Otros sobredimensionados | `usuarios.service.ts` (539), `email.service.ts` (449), `request-queue.service.ts` (416), `paquetes.controller.ts` (351), `mayoristas.service.ts` (329), `cleanup.service.ts` (297) | 495 · 459 · **borrado** · 359 · 150 · 340 | `request-queue.service.ts` desapareció entero en la Fase 5 y `mayoristas.service.ts` bajó a 150. Los otros cuatro siguen pendientes: no han sido objetivo de ninguna fase todavía. |
| `app.module.ts` | 238 | **136** | Casi a la mitad: la config salió a `core/config` y la lista de entidades a `autoLoadEntities`. Subió algo desde los 122 de la Fase 0 por los módulos añadidos después, y bajó un interceptor global al retirarse la cola. |
| Entidades compartidas vs. locales | 8 en `src/entities/` + 1 en `paquetes/entidades/` | Igual | Sin límites de agregado. |
| Acceso directo a repositorios ajenos | `PaquetesModule` (7), `CleanupModule` (4), `UsuariosModule` (2), `MayoristasModule` (2), `PdfModule` (1) | **`PaquetesService` 7 → 1** (solo el suyo), `PdfModule` 1 → **0**, `MayoristasService` y `ContactoService` → **0** | Fases 3 y 4. Quedan `CleanupModule` (4) y `UsuariosModule` (2). |
| Instancias de `CacheModule.register` | **6** | **1** | Una sola caché global, TTL en milisegundos. |
| Llamadas a `console.*` en `src/` | **70** | **0** en código de aplicación (20 en scripts de terminal, donde son la interfaz) | Incluía volcados de payload y trazas de autorización con `userId`. |
| Accesos a `process.env` | **8** archivos | **1** (`app.module.ts`, para `envFilePath`: se necesita antes de que exista la config) | Centralizado y validado con zod. |
| Archivos de test | 2 en `test/`, 0 en `src/`; jest no descubría ninguno | **21 suites, 363 pruebas** (5 snapshots) | Las de caracterización son las que han encontrado fallos reales: el arnés del Excel destapó, en su primera ejecución, que un refactor mío había roto toda la exportación. |
| Migraciones de base de datos | 0; `data-source.ts` inexistente | DataSource, scripts y sondeos listos; **0 migraciones escritas** | La reestructuración es la Fase 1. |

---

## 2. Diagnóstico detallado del estado actual

### 2.1 Violaciones a Clean Architecture

1. **Inversión total de la Regla de Dependencia:**
   En Clean Architecture, las dependencias deben apuntar hacia adentro (desde infraestructura y presentación hacia aplicación y dominio). En el proyecto actual, el "dominio" (entidades y servicios de negocio) depende directamente de:
   - **Persistencia (TypeORM):** Todas las entidades heredan o usan decoradores `@Entity`, `@Column`, `@ManyToMany` de `typeorm`, y los servicios extienden `SoftDeleteService<T>` (`src/common/services/soft-delete.service.ts`), el cual acopla la lógica de negocio a `Repository<T>`, `FindManyOptions` y `DeepPartial<T>`.
   - **HTTP y Express en servicios:** `PaquetesService.processImageWithCloudinary()` (`src/paquetes/paquetes.service.ts:1100-1107`) construye manualmente un objeto `Express.Multer.File` y llama a `axios.get(...)` dentro de un servicio de negocio.
   - **Framework y transporte en controladores:** `PaquetesController.generateExcel()` y `generatePDF()` (`src/paquetes/paquetes.controller.ts:278-350`) inyectan `@Res() res: Response` de Express para manipular headers y escribir buffers manualmente, acoplando la lógica de respuesta HTTP al controlador y saltándose el pipeline estándar de NestJS (interceptores y manejo global de excepciones).

2. **Modelo de dominio anémico:**
   Las entidades (`src/entities/*.entity.ts` y `src/paquetes/entidades/paquete.entity.ts`) son simples bolsas de datos (*data bags*) con decoradores de base de datos. No encapsulan invariantes (por ejemplo: que `fecha_fin >= fecha_inicio`, que `precio_total >= 0`, reglas de transición de `tipoAcceso` entre `'publico' | 'privado' | 'link-privado'`, cálculo de descuentos o validaciones de autorización). Toda esa lógica vive dispersa en DTOs o en métodos gigantes de los servicios.

3. **Ausencia de Puertos e Inversión de Dependencias (DIP):**
   No existen interfaces/puertos (`Symbol` o clases abstractas) para repositorios, almacenamiento de archivos, envío de correos, descarga de imágenes remotas o generación de reportes.
   - `PaquetesService` inyecta directamente 7 repositorios de TypeORM (`Paquete`, `Mayoristas`, `Hotel`, `Imagen`, `Itinerario`, `Destino`, `Usuario`), `DataSource`, `CloudinaryService` y `PaquetesNotificacionService`.
   - `UsuariosService` inyecta directamente `bcrypt`, `jsonwebtoken`, `Repository<Usuario>` y `EmailService`.
   Es imposible testear la lógica de negocio sin mockear implementaciones concretas de TypeORM, Cloudinary, Nodemailer o Axios.

4. **Importaciones circulares resueltas con parches:**
   En `src/entities/usuario.entity.ts:53-54` aparece explícitamente:
   ```ts
   // Import circular - se coloca al final del archivo
   import { Paquete } from '../paquetes/entidades/paquete.entity';
   ```
   Esto es síntoma directo de acoplamiento bidireccional entre el dominio de identidad/usuarios y el dominio de catálogo de paquetes.

---

### 2.2 Problemas de modularidad y cohesión

1. **Fronteras de módulos rotas (acceso cruzado a tablas ajenas):**
   En una arquitectura modular, cada módulo es dueño exclusivo de sus tablas/datos y expone servicios o puertos hacia afuera. Aquí ocurre lo contrario: cualquier módulo inyecta repositorios de cualquier tabla.

   | Módulo | Entidades ajenas que registra en `TypeOrmModule.forFeature` | Impacto en acoplamiento |
   | --- | --- | --- |
   | `PaquetesModule` | `Usuario`, `Mayoristas` (además de sus sub-entidades `Destino`, `Imagen`, `Itinerario`, `Hotel`, `Paquete`) | Consulta usuarios y mayoristas saltándose sus módulos |
   | `UsuariosModule` | `Contacto` (usada por `EmailService`) | Identidad depende directamente de la tabla de configuración de contacto |
   | `PdfModule` | `Paquete` | Un módulo técnico de renderizado PDF conoce el esquema y consulta la BD directamente |
   | `CleanupModule` | `Paquete`, `Usuario`, `Mayoristas`, `Imagen` | Un módulo de `common/` acoplado a todas las entidades del sistema |
   | `MayoristasModule` | `Paquete` (registrada en `forFeature([Mayoristas, Paquete])`, aunque ni siquiera se inyecta en `MayoristasService`) | Dependencia muerta que ensucia el módulo |

2. **Dependencias cruzadas invertidas y sin API pública de módulo:**
   - `UsuariosService` (`src/usuarios/usuarios.service.ts:27`) y `MayoristasService` (`src/mayoristas/mayoristas.service.ts:8`) importan `PaginationDto` y `PaginatedResponse` desde `../paquetes/dto/pagination.dto`. Un tipo transversal está escondido dentro de un módulo de negocio.
   - `EmailService` vive dentro de `src/usuarios/services/email.service.ts`, pero es importado por `PaquetesNotificacionService` (`src/paquetes/paquetes-notificacion.service.ts`). Un servicio transversal de infraestructura (SMTP) está secuestrado dentro del módulo de usuarios.
   - `CloudinaryModule` (`src/cloudinary/cloudinary.module.ts`) importa `UsuariosModule` únicamente para usar `AdminGuard` en `UploadController`. Lo mismo ocurre en `MayoristasModule`, `ContactoModule`, `PaquetesModule` y `AdminModule`. La autenticación/autorización debería ser transversal, no forzar a todos los módulos a importar `UsuariosModule`.
   - `PaquetesModule` tiene imports redundantes a sí mismo (`../paquetes/paquetes.controller` y `../paquetes/paquetes.service` en `src/paquetes/paquetes.module.ts:6-9`).

3. **God Classes y sobrecarga de responsabilidades:**
   - `src/paquetes/paquetes.service.ts` (1,558 líneas): maneja CRUD transaccional, parseo de texto de itinerarios, descarga HTTP con Axios, subida por lotes a Cloudinary, gestión de hoteles e imágenes, listados públicos cacheados, estadísticas, control de acceso a paquetes privados y envío de notificaciones.
   - `src/excel/templates/paquete-excel.template.ts` (1,766 líneas): concentra validación, transformación de datos, configuración visual, construcción de celdas y generación de buffer en una única clase monolítica.
   - `src/usuarios/usuarios.service.ts` (539 líneas): mezcla gestión de usuarios/roles, registro/login/JWT/bcrypt, recuperación de contraseña, perfil personal y *seeding* del usuario administrador en `onModuleInit()`.
   - `src/paquetes/paquetes.controller.ts` (351 líneas): define dos controladores distintos (`PaquetesPublicController` y `PaquetesController`) en un mismo archivo.

4. **Inconsistencias estructurales, de idioma y código muerto:**
   - **Carpetas duplicadas para propósitos similares:** `src/common/` (contiene módulos completos como `cleanup.module.ts` y `queue.module.ts`, además de interceptores, validadores, decoradores y servicios) convive con `src/utils/` (contiene otros interceptores como `large-payload.interceptor.ts` y `debug-body.interceptor.ts`, y `generar-url.util.ts`).
   - **Ubicación inconsistente de entidades:** 8 entidades en `src/entities/` y 1 en `src/paquetes/entidades/paquete.entity.ts`.
   - **Estructura inconsistente en `admin/`:** `src/admin/cleanup.controller.ts` está en la raíz del módulo, mientras que `admin-usuarios.controller.ts` y `admin-queue.controller.ts` están en `src/admin/controllers/`. Además `admin/` no tiene casos de uso propios, actúa como fachada sobre servicios ajenos.
   - **Mezcla de idiomas y estilos:** `entidades/` vs. `entities/`, `mayoristas.entity.ts` (plural) vs. `usuario.entity.ts` (singular), camelCase (`codigoUrl`, `esPublico`, `tipoAcceso`) mezclado con snake_case (`precio_total`, `fecha_inicio`, `duracion_dias`, `nombre_completo`) en las mismas entidades y JSON de respuesta.
   - **Código muerto y archivos de prueba en producción:** `src/usuarios/middleware/optional-auth.middleware.ts` coexiste con `src/usuarios/guards/optional-auth.guard.ts` y no está importado en ningún archivo de `src/`. Asimismo, `src/assets/imagenes/COTIZACIÓN EJEMPLO (1).pdf` (con espacios, tilde y `(1)`) está dentro de `src/assets/imagenes/` y `nest-cli.json` lo empaqueta automáticamente dentro de `dist/`.

---

### 2.3 Problemas de escalabilidad y resiliencia

1. **Estado en memoria sin límites claros y vulnerable a reinicios:**
   - `RequestQueueService` (`src/common/services/request-queue.service.ts:37-50`): mantiene `queue: QueueTask[]`, `processing`, `metrics` y `dailyStats: Map` en la RAM del proceso Node.js. En una instancia con recursos mínimos, si el proceso se reinicia o se hace deploy, las tareas en curso se pierden, y `dailyStats` crece indefinidamente sin política de expiración.
   - `EmailService.recentlySent` (`src/usuarios/services/email.service.ts:14`): es un `Map<string, number>` en memoria sin tope máximo ni limpieza periódica programada, lo que puede convertirse en un *memory leak* lento.
   - `CacheModule`: en un entorno de una sola instancia la caché en memoria es válida y gratuita, pero hoy está fragmentada en múltiples instancias locales y consume RAM de forma descoordinada.

2. **`QueueInterceptor` global como cuello de botella y API deprecada:**
   - `QueueInterceptor` está registrado como `APP_INTERCEPTOR` global en `src/app.module.ts:235`. Toda petición HTTP que no sea `GET` (y no tenga `@SkipQueue()`) pasa por una cola con `maxConcurrency = 3` (`src/common/services/request-queue.service.ts:41`).
   - Esto significa que **el login, registro, creación de contacto o cualquier mutación compite por 3 slots globales**, degradando la latencia bajo carga concurrente en lugar de encolar únicamente trabajos pesados reales (exportaciones, procesamiento masivo de imágenes, envíos de correo).
   - Además, `src/common/interceptors/queue.interceptor.ts:44` usa `next.handle().toPromise()`, método **deprecado en RxJS 7** (`rxjs: ^7.8.2`) y propenso a problemas de suscripción/cancelación cuando el cliente cierra la conexión.

3. **Configuración rota y duplicada de `CacheModule`:**
   - `CacheModule.register(...)` está registrado **6 veces**: en `AppModule` (`isGlobal: true, ttl: 300`), y de nuevo localmente en `PaquetesModule` (`ttl: 30`), `UsuariosModule` (`ttl: 60`), `AdminModule` (`ttl: 30`), `MayoristasModule` (`ttl: 30`) y `ContactoModule` (`ttl: 300`). Esto crea instancias de caché aisladas por módulo en lugar de una caché compartida coherente (cuando `AdminUsuariosController` limpia su caché local, no invalida necesariamente la del módulo `UsuariosModule`).
   - **Bug crítico de unidades:** El proyecto usa `@nestjs/cache-manager` `^3.0.1` y `cache-manager` `^7.2.4`, donde `ttl` se expresa en **milisegundos**, no en segundos. Los comentarios indican `ttl: 300 // 5 minutos` (`src/app.module.ts:44`) y `@CacheTTL(300) // 5 minutos` (`src/paquetes/paquetes.controller.ts:48`), pero en runtime equivalen a **300 ms** (0.3 segundos) y **30 ms**, volviendo la caché prácticamente inoperante.

4. **Tareas programadas (`@Cron`) duplicadas y sin protección contra solapamientos:**
   - `ScheduleModule.forRoot()` se importa **dos veces**: en `src/common/cleanup.module.ts:13` y en `src/common/queue.module.ts:12`. Debe registrarse una única vez en el módulo raíz.
   - `CleanupService` (`src/common/services/cleanup.service.ts:34`) tiene `@Cron('0 2 * * *')` hardcodeado, ignorando `CLEANUP_HOUR` y `CLEANUP_MINUTE` definidos en `src/common/config/cleanup.config.ts`.
   - No existe un guardia de ejecución (`isRunning` / lock en MySQL) que impida que dos ejecuciones se solapen si el job tarda más de lo esperado o durante un *rolling restart* breve.

5. **Procesamiento síncrono en el hilo de petición HTTP:**
   - La generación de Excel (`ExcelJS`), PDF (`PDFKit`), descarga remota de imágenes con `axios` y subida múltiple a Cloudinary ocurren dentro del ciclo request-response HTTP, bloqueando conexiones y arriesgando timeouts en proxies inversos (Nginx/Cloudflare).

6. **`AppModule` sobrecargado como módulo de configuración:**
   - `src/app.module.ts` tiene 238 líneas porque contiene la lógica completa de parseo de certificados PEM/base64 para TLS/SSL, enmascarado de credenciales y el listado manual de las 9 entidades en lugar de usar `autoLoadEntities: true` y un módulo dedicado de base de datos.

---

### 2.4 Seguridad, calidad y brechas con la documentación

#### Contradicciones directas entre `README.md` y el código real

| Qué afirma `README.md` | Qué ocurre realmente en el código | Severidad |
| --- | --- | --- |
| *"CORS restringido"* | `src/main.ts:53-58` usa `origin: true, credentials: true`, reflejando dinámicamente **cualquier origen** con credenciales | **Alta** |
| *"DTOs estrictos + whitelist + forbidNonWhitelisted"* | `src/main.ts:64-66` configura `whitelist: false` y `forbidNonWhitelisted: false` globalmente | **Alta** |
| *"payload limitado"* | `src/main.ts:40-41` configura `json({ limit: '200mb' })` y `urlencoded({ limit: '200mb' })` globalmente (riesgo de DoS por memoria) | **Alta** |
| *"synchronize desactivado: los cambios de esquema van por migraciones"* | No existe carpeta `migrations/`, ni `data-source.ts`, ni scripts de migración en `package.json` | **Alta** |
| Variables de DB documentadas en `README.md` | `src/app.module.ts:73-76` exige `DB_TYPE` y lanza error si falta, pero `DB_TYPE` no aparece en la sección `.env` del `README.md` | **Media** |

#### Otros riesgos de seguridad y calidad verificados

1. **Secreto JWT con fallback inseguro:**
   `src/usuarios/usuarios.service.ts:43-44`:
   ```ts
   private readonly JWT_SECRET =
     process.env.JWT_SECRET || 'viadca-secret-key-change-in-production';
   ```
   Si `JWT_SECRET` falta en producción, la app arranca con una clave pública predecible en lugar de fallar en el arranque (*fail-fast*).

2. **Credenciales de administrador hardcodeadas en `onModuleInit`:**
   `src/usuarios/usuarios.service.ts:59-84`: `createMainAdmin()` crea automáticamente `admin` / `admin123456` si no existe un admin y lo escribe en logs (`this.logger.log(...)`). Esto mezcla *seeding* con arranque productivo y deja credenciales conocidas por defecto.

3. **Riesgo de Inyección SQL en filtros y ordenamientos dinámicos:**
   `src/paquetes/paquetes.service.ts:77, 420-430` y `src/mayoristas/mayoristas.service.ts:221`: `mapearCampoFiltro(campo)` hace fallback a `` `p.${campo}` `` o `` `m.${campo}` `` e interpola la clave directamente en `qb.andWhere(`${campoMapeado} = :${key}`, ...)`. Un atacante puede enviar query params con nombres arbitrarios o caracteres SQL en la clave.

4. **Riesgo de SSRF (Server-Side Request Forgery) en descarga de imágenes:**
   `src/paquetes/paquetes.service.ts:1095`: `axios.get(url, { responseType: 'arraybuffer' })` descarga cualquier URL suministrada en `imageDto.contenido` cuando `tipo === 'google_places_url'`, sin validar esquema (`https`), whitelist de dominios permitidos, bloqueo de IPs privadas/loopback/metadata (`169.254.169.254`), ni límite máximo de bytes o timeout.

5. **Observabilidad precaria:**
   Existen **70 llamadas a `console.log` / `console.error` / `console.warn` / `console.debug`** en `src/` (35 en `paquetes.service.ts`, 17 en `paquetes.controller.ts` incluyendo `console.log('🔐 DEBUG /mis-paquetes - req.user completo:', user)`), sin formato JSON, sin `correlationId`, y sin un `ExceptionFilter` global que estandarice respuestas de error.

6. **Testing prácticamente inexistente y configuración rota:**
   Solo hay 2 tests en `test/` (`test/cleanup.service.spec.ts` y `test/app.e2e-spec.ts`) y **0 tests en `src/`**. Además, `package.json:96-97` configura Jest con `"rootDir": "src"` y `"testRegex": ".*\\.spec\\.ts$"`, por lo que `pnpm run test` ni siquiera ejecuta `test/cleanup.service.spec.ts`.

7. **TypeScript permisivo y dependencias sucias:**
   - `tsconfig.json:17-19` tiene `noImplicitAny: false`, `strictBindCallApply: false` y `noFallthroughCasesInSwitch: false`.
   - `package.json` mezcla herramientas de compilación/CLI y tipos dentro de `dependencies` de producción (`@nestjs/cli`, `@nestjs/schematics`, `@swc/cli`, `@swc/core`, `typescript`, `@types/bcrypt`, `@types/jsonwebtoken`, `@types/multer`, `@types/nodemailer`, `@types/pdfkit`), incluye paquetes aparentemente sin uso o duplicados (`xlsx` frente a `exceljs`, `nestjs-prometheus`, y el paquete npm obsoleto `crypto` frente a `node:crypto`).

---

### 2.5 Mapa actual de acoplamiento

```mermaid
flowchart LR
    APP["AppModule (Config + DB + Cache + Throttler + QueueInterceptor global)"]
    PAQ["PaquetesModule (PaquetesService: 1,558 LOC)"]
    USU["UsuariosModule (Auth + CRUD + EmailService)"]
    MAY["MayoristasModule"]
    CON["ContactoModule"]
    CLD["CloudinaryModule"]
    ADM["AdminModule"]
    PDF["PdfModule"]
    EXC["ExcelModule"]
    CLN["CleanupModule (Cron hardcodeado)"]
    QUE["QueueModule (Cola en RAM max=3)"]

    ENT["src/entities/* (8 entidades) + paquetes/entidades/paquete.entity.ts"]

    APP --> PAQ
    APP --> USU
    APP --> MAY
    APP --> CON
    APP --> CLD
    APP --> ADM
    APP --> PDF
    APP --> CLN
    APP --> QUE

    PAQ --> CLD
    PAQ --> EXC
    PAQ --> PDF
    PAQ --> USU
    PAQ --> ENT

    USU --> ENT
    USU -. "import circular parcheado" .-> PAQ
    PAQ -. "notificaciones SMTP" .-> USU

    MAY --> USU
    MAY --> ENT
    CON --> USU
    CON --> ENT
    CLD --> USU
    ADM --> CLN
    ADM --> USU
    ADM --> QUE
    PDF --> ENT
    CLN --> CLD
    CLN --> ENT
```

### 2.6 Complejidad de las consultas

**Medido contra una base de datos real**: MySQL 8.0.46 local, 20.000 paquetes,
160.000 imágenes, 60.000 destinos, 1.000 hoteles. Las cifras salen de ejecutar
los servicios de verdad —no SQL escrito a mano que se les parezca— con
`relationLoadStrategy` por defecto y el logger de TypeORM contando consultas.

Esto importa porque **tres de las conclusiones que se sacaron leyendo el código
resultaron falsas**, y solo se cayeron al cronometrarlas. Están anotadas abajo.

#### Lo que se arregló: el listado paginado, 57 veces más rápido

| | antes | después |
| --- | --- | --- |
| `findAllPaginated` (página 1, 6 filas) | **1.715 ms** | **30 ms** |

Dos causas, las dos de forma de consulta, ninguna de índices.

**1. El `COUNT` se hacía sobre la unión de las colecciones.** Para devolver un
único número, la consulta unía `imagenes` y `mayoristas` y luego aplicaba
`COUNT(DISTINCT p.id)`. Ocho imágenes por paquete son ocho veces más filas
intermedias que recorrer para llegar al mismo total: **839 ms con los `join`,
4 ms sin ellos**. Ninguna entrada de `FILTROS_PERMITIDOS` ni la búsqueda general
mira `imagenes`, así que esa unión nunca hizo falta para contar; `mayoristas` sí
puede hacer falta, y ahora se une solo cuando algún filtro la usa. La decisión se
deriva de la propia lista blanca, para que un filtro nuevo sobre `mayoristas.*`
la recoja sin que nadie se acuerde de tocar esto.

**2. `skip`/`take` sobre un `leftJoin` de colecciones materializa la unión
entera.** TypeORM no puede paginar en la consulta principal —una fila por imagen
daría seis imágenes, no seis paquetes—, así que arma una tabla derivada con
**toda** la unión y le aplica `DISTINCT … LIMIT 6` encima: unas 160.000 filas,
`contenido` (`mediumtext`) incluido, para quedarse con seis ids. Ahora se piden
primero los ids de la página, sin unir ninguna colección, y después sus datos
acotados con `IN`.

Verificado comparando la salida de 14 combinaciones de filtros, orden, búsqueda y
paginación contra el código original: **idéntica en las 14**, campo por campo.

#### Dos fallos de corrección que esto destapó

**La búsqueda general no llevaba paréntesis.** La cláusula era una cadena con
`OR` sueltos, y como `AND` liga más fuerte, lo que MySQL leía era
`(eliminado_en IS NULL AND titulo LIKE x) OR codigo_url LIKE x OR …`. No colaba
paquetes borrados de milagro: `eliminadoEn` es `@DeleteDateColumn`, así que
TypeORM añade por su cuenta un `AND (eliminado_en IS NULL)` ya entre paréntesis,
y **ese** era el que sostenía el filtro; el `.where()` del servicio quedaba
absorbido por el `OR` y no pintaba nada. Se comprobó marcando un paquete como
borrado y buscándolo por su `codigo_url`: no aparece. Pero es una trampa —
cualquier condición añadida después cae dentro del `OR` y deja de aplicarse, que
es exactamente lo que pasó al paginar por ids: el `IN (…)` se ató solo a la última
rama y la página devolvió 100 filas en vez de 10. Ahora va en `Brackets`.

**La paginación no desempataba.** Con dos filas del mismo precio o título, el
reparto entre páginas cambiaba de una consulta a otra: una fila podía salir dos
veces y otra ninguna. TypeORM añadía un `, p_id ASC` en su subconsulta de ids;
al pedir los ids a mano hay que ponerlo a mano. Se detectó porque la salida
difería del original justo en el caso de orden por precio, donde todas las filas
sembradas empatan.

#### Los índices no estaban justificados

El diagnóstico de partida se confirmó —`grep -rn "@Index" src` no devuelve nada,
y la base solo tiene lo que MySQL crea sola: claves primarias, `unique` y claves
foráneas—, pero **la conclusión que se sacó de él era falsa**.

Se crearon los cuatro índices que la lectura señalaba
(`eliminado_en, activo, es_publico, creado_en`, y los `(paquete_id, orden)`) y se
midió con ellos y sin ellos, antes y después de arreglar las consultas:

| | con índices | sin índices |
| --- | --- | --- |
| listado paginado, 14 casos | 9–271 ms | 9–271 ms |

**Ninguna diferencia medible.** El `EXPLAIN` confirma por qué: el filtro de este
listado es `eliminado_en IS NULL`, que casa con 18.000 de 20.000 filas. Un índice
no selectivo no ahorra nada, y recorrer la tabla entera *es* el plan correcto.
Antes de arreglar las consultas tampoco ayudaban, por otra razón: el coste no
estaba en encontrar las filas sino en el producto cartesiano de después.

Así que **no se añade ninguna migración de índices**. Cuando el catálogo crezca o
aparezcan filtros selectivos de verdad, la medición hay que repetirla; los
scripts para sembrar y medir están descritos aquí y se rehacen en una tarde.

> **Lo que sí quedó anotado para la Fase 1.** `imagenes.paquete_id`,
> `imagenes.hotel_id`, `destinos.paquete_id` e `itinerario.paquete_id` son
> `varchar(255)` —1.020 octetos— mientras las claves a las que apuntan son
> `varchar(36)`, 144. Siete veces más anchas, en los índices del `join` más
> transitado del esquema. Es un cambio de tipo de columna, así que pertenece a la
> migración de la Fase 1, que ya toca estas tablas. No se midió su efecto por
> separado.

#### Las otras tres consultas

| Consulta | Antes | Ahora | Qué se hizo |
| --- | --- | --- | --- |
| `getPaquetesStats` | 3 consultas encadenadas | **16 ms**, 2 en paralelo | `inactivos` es `total − activos` por definición: su consulta no aportaba ningún dato. Las dos que quedan no dependen una de otra, así que van con `Promise.all`. |
| `findAllCustomHotelsFull` | catálogo entero, filtrado en JavaScript | **159 ms**, 500 filas | El `isCustom` se comprobaba después, en un bucle, así que MySQL mandaba todos los paquetes para tirar casi todos. Ahora el filtro va en el `WHERE`, por ruta de propiedad (`hotel: { isCustom: true }`) y no por nombre de columna, para que sobreviva al renombrado de la Fase 1. |
| `findAllPublicSimple` | 2.771 ms, el catálogo entero | **29–50 ms**, una página | Paginado. Es el único cambio que rompe el contrato de la API, y el único que de verdad lo arregla: ver abajo. |

#### `findAllPublicSimple`: por qué hubo que cambiar el contrato

Era el endpoint público más transitado y el único que seguía caro. Une `imagenes`
y `destinos` a la vez, y unir **dos** colecciones multiplica: 7.791 paquetes × 8
imágenes × 3 destinos = **186.984 filas** para devolver 7.791 registros.

Se probaron antes las tres salidas que **no** tocan el contrato. **Las tres
fallaron**, y esto es lo que justifica haber montado la base de datos:

| Intento | Resultado |
| --- | --- |
| Pedir solo las columnas que el DTO usa | 1.362 → 1.042 ms. Solo un 23%: el coste son las filas, no las columnas. |
| Traer solo la primera imagen con `ROW_NUMBER() OVER (PARTITION BY …)` | 1.357 ms, **igual de lento** pese a devolver 24 veces menos filas. |
| `relationLoadStrategy: 'query'` de TypeORM, una consulta por relación | **Más de 300 segundos.** Abortado por tiempo de espera. |

La consulta base, en cambio, tarda 29 ms: encontrar los ids que cumplen el filtro
es barato. Todo el coste estaba en el transporte.

Agotado eso, lo que quedaba era lo único que de verdad lo arregla: **el endpoint
no paginaba**. No aceptaba parámetros y devolvía el catálogo activo completo a
cualquiera sin autenticar.

##### El cambio

`GET /paquetes/listado` acepta `page` y `limit`, y devuelve la misma envoltura
`{ data, pagination }` que el resto de listados.

| | antes | después |
| --- | --- | --- |
| Respuesta | array de 7.791 objetos | `{ data: [...12], pagination: {...} }` |
| Tiempo | **2.771 ms** | **29–50 ms** |
| Consultas | 1 | 3 (2 en la página vacía) |

**Esto rompe al frontend**, que hoy consume el array directamente. Es el motivo de
que vaya en su propia rama y no mezclado con las fases 4 y 5: puede esperar a que
el consumidor se adapte.

Decisiones que no son obvias:

- **El DTO no extiende `PaginationDto`.** Aquel declara también `noPagination`,
  que devuelve el listado entero; heredarlo aquí desharía el arreglo, y en una
  ruta sin autenticación sería una forma de pedir 2,7 s de trabajo por petición.
  También se deja fuera `search`, que implicaría un `LIKE` sobre la tabla sin
  autenticar y que nadie ha pedido. Hay una prueba de cada cosa.
- **El `limit` por defecto es 12, no 6** como en el panel. Es el único número
  elegido por cómo se ve —la cuadrícula de tarjetas— y no por coste: 6 y 12
  cuestan lo mismo ahora que la consulta no arrastra el catálogo.
- **Se piden los ids antes que los datos**, igual que en el listado de
  administración y por el mismo motivo. Aquí pesaría más, porque son dos
  colecciones en lugar de una.
- **El desempate por `id` no es cosmético.** `creado_en` tiene precisión de
  segundo, así que dos paquetes de la misma importación empatan; sin desempate, el
  reparto entre páginas cambia entre peticiones y una fila sale dos veces o
  ninguna. Comprobado recorriendo 40 páginas seguidas: **480 códigos distintos, 0
  repetidos**.

##### Un fallo que este cambio estuvo a punto de introducir

La ruta llevaba `@CacheKey('paquetes:publico:simple')`, una clave **constante**.
Era correcta mientras la respuesta fuese siempre la misma; al aceptar `page` deja
de serlo, y la primera página que se pidiera habría quedado guardada y servida
para todas las demás durante cinco minutos.

El arreglo es quitar el `@CacheKey`: sin él, `CacheInterceptor` usa como clave
`httpAdapter.getRequestUrl(request)`, la URL completa con su query. Como eso es un
detalle del paquete y no de este código, no basta con leerlo —hay un e2e que
levanta un Nest de verdad y comprueba que dos páginas no comparten entrada, que
repetir una sí la sirve de caché, y que la ruta real no ha recuperado una clave
fija. Verificado por mutación: reponer el `@CacheKey` pone las cuatro en rojo.

> La caché HTTP (`@CachePublica(300)`) sigue tapando el caso medio, pero ya no
> tiene que tapar nada caro: la primera petición tras cada expiración pasó de
> 2,7 s a unos 40 ms.

---

## 3. Arquitectura objetivo propuesta

### 3.1 Por qué Modular Monolith + Clean Architecture

Para el tamaño y contexto de `viadca-backv1`, **migrar a microservicios sería sobreingeniería**: multiplicaría la complejidad operativa (latencia de red, transacciones distribuidas, múltiples despliegues, observabilidad distribuida) cuando el equipo y el dominio aún comparten una base transaccional coherente.

La solución ideal es un **Monolito Modular (Modular Monolith)** donde cada dominio de negocio aplica **Clean Architecture (Arquitectura Hexagonal / Puertos y Adaptadores)** internamente:

1. **Aislamiento de dominio:** La lógica de negocio (paquetes, usuarios, mayoristas, contacto) no sabe si usa MySQL, TypeORM, Express, Cloudinary o Nodemailer.
2. **Fronteras estrictas entre módulos:** Ningún módulo accede a los repositorios, entidades ORM o detalles internos de otro módulo; la comunicación ocurre únicamente a través de **contratos públicos (`index.ts` / Puertos / Eventos de Dominio)**.
3. **Preparado para crecer si un día hace falta:** Aunque hoy corra en una única instancia económica (Node.js + MySQL 8), si en el futuro la generación de PDF/Excel o las notificaciones crecieran en demanda, ya estarán desacopladas por puertos para moverse a adaptadores dedicados.

---

### 3.2 Capas y Regla de Dependencia

```mermaid
flowchart TB
    subgraph "Capa Externa — Drivers y Adaptadores"
        PRES["Presentation (Controllers HTTP, DTOs de entrada, Guards, Pipes, Presenters)"]
        INFRA["Infrastructure (TypeORM Entities/Repos, MySQL 8, Cloudinary, SMTP, ExcelJS, PDFKit, In-Memory Cache)"]
    end

    subgraph "Capa Intermedia — Orquestación"
        APP["Application (Use Cases / Command & Query Handlers, Ports/Interfaces, Mappers, App Events)"]
    end

    subgraph "Núcleo — Reglas de Negocio Puras"
        DOM["Domain (Entities ricas, Value Objects, Domain Errors, Domain Services, Policies)"]
    end

    PRES --> APP
    INFRA --> APP
    INFRA --> DOM
    APP --> DOM
```

**Regla de oro:** El código fuente en `domain/` **solo puede importar** TypeScript estándar y otros archivos de `domain/` (y primitives puras de `shared/domain`). Nunca importa `@nestjs/*`, `typeorm`, `express`, `axios`, `cloudinary` ni `nodemailer`.

---

### 3.3 Estructura de carpetas propuesta

```text
src/
├── main.ts                                      # Bootstrap mínimo (helmet, CORS whitelist, pipes, swagger)
├── app.module.ts                                # Composición limpia de CoreModule + Modules
│
├── core/                                        # Infraestructura transversal (sin lógica de negocio)
│   ├── config/                                  # registerAs() + validación Zod/Joi en arranque
│   │   ├── app.config.ts
│   │   ├── database.config.ts
│   │   ├── auth.config.ts
│   │   ├── cloudinary.config.ts
│   │   ├── mail.config.ts
│   │   └── cleanup.config.ts
│   ├── database/                                # TypeORM config, data-source.ts, BaseOrmEntity, NamingStrategy
│   │   ├── database.module.ts
│   │   ├── base-soft-delete.orm-entity.ts
│   │   └── snake-naming.strategy.ts
│   ├── cache/                                   # CacheModule único en memoria con límite de RAM (TTL en ms explícito)
│   ├── tasks/                                   # Limitador de concurrencia ligero + cola opcional en MySQL 8 (costo $0)
│   ├── logger/                                  # Pino/Winston JSON logger + CorrelationId middleware
│   ├── http/                                    # ExceptionFilter global, ResponseInterceptor, Pagination helpers
│   └── health/                                  # @nestjs/terminus (/health, /ready)
│
├── shared/                                      # Primitivas compartidas y puertos transversales (sin acoplamiento a negocio)
│   ├── domain/                                  # BaseEntity, ValueObject, DomainError, Result, PaginatedResult
│   ├── application/                             # PaginationQuery, Ports (StoragePort, MailerPort, CachePort, TaskQueuePort)
│   └── infrastructure/                          # Adaptadores transversales reutilizables
│       ├── storage/                             # CloudinaryStorageAdapter (implementa StoragePort)
│       ├── mailer/                              # SmtpMailerAdapter (implementa MailerPort) + templates base
│       └── security/                            # UrlSafetyValidator (anti-SSRF), JwtTokenService, BcryptHasher
│
├── modules/                                     # Bounded Contexts independientes (Modular Monolith)
│   ├── auth/                                    # Autenticación, JWT, verificación de email, reset password
│   │   ├── domain/
│   │   ├── application/
│   │   ├── infrastructure/
│   │   └── presentation/
│   │
│   ├── users/                                   # Gestión de usuarios, roles y perfil (sin lógica de paquetes)
│   │   ├── domain/
│   │   │   ├── entities/user.entity.ts
│   │   │   ├── value-objects/email.vo.ts
│   │   │   ├── enums/user-role.enum.ts
│   │   │   └── errors/
│   │   ├── application/
│   │   │   ├── ports/user.repository.port.ts
│   │   │   ├── use-cases/
│   │   │   └── dtos/
│   │   ├── infrastructure/
│   │   │   ├── persistence/user.orm-entity.ts
│   │   │   └── persistence/typeorm-user.repository.ts
│   │   ├── presentation/
│   │   │   ├── controllers/users.controller.ts
│   │   │   ├── controllers/admin-users.controller.ts
│   │   │   └── dtos/
│   │   ├── users.module.ts
│   │   └── index.ts                             # Única puerta de entrada pública del módulo
│   │
│   ├── packages/                                # Core del negocio: Paquetes, Hoteles, Destinos, Itinerarios, Imágenes
│   │   ├── domain/
│   │   │   ├── entities/                        # Package (Aggregate Root), Hotel, Destination, Itinerary, PackageImage
│   │   │   ├── value-objects/                   # Money, AccessType, PackageCode, DateRange, GeoCoordinates
│   │   │   ├── policies/package-access.policy.ts
│   │   │   └── errors/
│   │   ├── application/
│   │   │   ├── ports/
│   │   │   │   ├── package.repository.port.ts
│   │   │   │   ├── wholesaler-lookup.port.ts    # Contrato hacia módulo wholesalers
│   │   │   │   ├── user-lookup.port.ts          # Contrato hacia módulo users
│   │   │   │   └── remote-image-fetcher.port.ts
│   │   │   ├── use-cases/                       # 1 clase = 1 caso de uso (SRP)
│   │   │   │   ├── create-package.use-case.ts
│   │   │   │   ├── update-package.use-case.ts
│   │   │   │   ├── list-public-packages.use-case.ts
│   │   │   │   ├── list-admin-packages.use-case.ts
│   │   │   │   ├── get-package-by-code.use-case.ts
│   │   │   │   ├── list-user-private-packages.use-case.ts
│   │   │   │   ├── upload-package-image.use-case.ts
│   │   │   │   ├── delete-package.use-case.ts
│   │   │   │   └── get-package-stats.use-case.ts
│   │   │   ├── services/                        # Servicios de aplicación (ej. ItineraryParser)
│   │   │   └── mappers/
│   │   ├── infrastructure/
│   │   │   ├── persistence/                     # *.orm-entity.ts, TypeOrmPackageRepository, whitelist de filtros
│   │   │   ├── adapters/                        # SafeHttpImageFetcherAdapter, WholesalerModuleAdapter
│   │   │   └── listeners/                       # Listeners de eventos (ej. notificación por email asíncrona)
│   │   ├── presentation/
│   │   │   ├── controllers/
│   │   │   │   ├── packages-public.controller.ts
│   │   │   │   ├── packages-admin.controller.ts
│   │   │   │   └── packages-export.controller.ts
│   │   │   └── dtos/
│   │   ├── packages.module.ts
│   │   └── index.ts
│   │
│   ├── wholesalers/                             # Mayoristas (mismo patrón domain/application/infrastructure/presentation)
│   ├── contact/                                 # Configuración de contacto (expone puerto de lectura para mailer)
│   ├── media/                                   # Endpoints admin de subida/borrado sobre StoragePort
│   ├── documents/                               # Exportación Excel y PDF desacoplada de TypeORM
│   │   ├── application/ports/package-export-data.port.ts
│   │   ├── excel/                               # Builder, Styles, Formatter, Validator (adiós 1,766 LOC)
│   │   └── pdf/                                 # PdfQuoteGenerator desacoplado de repositorios
│   └── maintenance/                             # Limpieza programada (cron único con guardia isRunning / GET_LOCK MySQL)
│
├── database/                                    # Artefactos de base de datos fuera de src/ lógico de negocio
│   ├── data-source.ts                           # CLI DataSource para TypeORM migrations
│   ├── migrations/                              # Migraciones versionadas reales
│   └── seeds/                                   # Seed explícito de admin y datos iniciales (no en onModuleInit)
│
└── assets/                                      # Solo recursos productivos versionados (ej. logo.png)

test/
├── unit/                                        # Tests unitarios puros (domain + use-cases sin mocks pesados)
├── integration/                                 # Tests de adaptadores y repositorios
└── e2e/                                         # Tests HTTP end-to-end
```

---

### 3.4 Reglas estrictas por capa

| Capa | Responsabilidad | Puede importar | Prohibido importar |
| --- | --- | --- | --- |
| **Domain** | Entidades con comportamiento, Value Objects, políticas, errores de dominio, eventos | TypeScript estándar, otros elementos del mismo `domain/`, `shared/domain` | `@nestjs/*`, `typeorm`, `express`, `axios`, `cloudinary`, `nodemailer`, DTOs HTTP, otros módulos |
| **Application** | Casos de uso (1 por acción), definición de puertos (`interfaces`/`abstract`), mappers dominio↔DTO de aplicación | `domain/` propio, `shared/domain`, `shared/application`, `index.ts` de puertos públicos permitidos | Entidades ORM, `Repository<T>` de TypeORM, `Request`/`Response` HTTP, librerías de infraestructura |
| **Infrastructure** | Implementación de puertos (TypeORM repos, MySQL 8, Cloudinary, SMTP, ExcelJS, PDFKit, In-Memory Cache) | `domain/`, `application/`, `core/`, librerías externas (ORM, SDKs) | `presentation/` (controllers, DTOs HTTP) |
| **Presentation** | Controllers REST, validación HTTP (`class-validator`), Guards, Pipes, Swagger, mapeo Request→Command | `application/` (casos de uso/puertos), `core/http`, `@nestjs/common` | Repositorios TypeORM, acceso directo a BD, SDKs externos |

---

### 3.5 Ejemplos concretos: Antes vs. Después

#### Ejemplo 1: Desacoplar `PaquetesService` mediante Puertos y Casos de Uso

**Antes (`src/paquetes/paquetes.service.ts`):** Un único servicio de 1,558 líneas extiende `SoftDeleteService<Paquete>`, inyecta 7 repositorios TypeORM, `DataSource`, `CloudinaryService` y `axios`.

**Después (Clean Architecture):**
```ts
// modules/packages/domain/entities/package.entity.ts (puro, sin TypeORM)
export class TravelPackage {
  private constructor(private readonly props: TravelPackageProps) {}

  static create(input: CreateTravelPackageProps): TravelPackage {
    if (input.endDate < input.startDate) {
      throw new InvalidPackageDateRangeError();
    }
    if (input.totalPrice < 0) {
      throw new InvalidPackagePriceError();
    }
    return new TravelPackage({ ...input, id: input.id ?? crypto.randomUUID() });
  }
}

// modules/packages/application/ports/package.repository.port.ts
export const PACKAGE_REPOSITORY = Symbol('PACKAGE_REPOSITORY');
export interface PackageRepositoryPort {
  save(pkg: TravelPackage): Promise<TravelPackage>;
  findByCode(code: string): Promise<TravelPackage | null>;
}

// modules/packages/application/use-cases/create-package.use-case.ts
@Injectable()
export class CreatePackageUseCase {
  constructor(
    @Inject(PACKAGE_REPOSITORY) private readonly packageRepo: PackageRepositoryPort,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  async execute(command: CreatePackageCommand): Promise<PackageView> {
    const pkg = TravelPackage.create(command);
    // Lógica pura de orquestación sin conocer MySQL, TypeORM ni Express
    const saved = await this.packageRepo.save(pkg);
    return PackageMapper.toView(saved);
  }
}
```
*Por qué mejora:* El caso de uso puede probarse en milisegundos con un `InMemoryPackageRepository` y un `FakeStorageAdapter`, sin levantar MySQL ni NestJS.

#### Ejemplo 2: Sacar `EmailService` de `UsuariosModule` hacia `shared/infrastructure/mailer`

**Antes:** `src/usuarios/services/email.service.ts` vive dentro de `usuarios/`, consulta `@InjectRepository(Contacto)` directamente y `PaquetesModule` tiene que importar `UsuariosModule` para enviar correos.

**Después:**
```ts
// shared/application/ports/mailer.port.ts
export const MAILER_PORT = Symbol('MAILER_PORT');
export interface MailerPort {
  send(message: MailMessage): Promise<void>;
}

// modules/contact/application/ports/contact-info.port.ts
export const CONTACT_INFO_PORT = Symbol('CONTACT_INFO_PORT');
export interface ContactInfoPort {
  getPublicContact(): Promise<PublicContactInfo | null>;
}
```
`SmtpMailerAdapter` implementa `MailerPort` usando Nodemailer y consume `CONTACT_INFO_PORT` (sin saber si viene de MySQL o de la caché en memoria). `packages` y `auth` dependen únicamente de `MAILER_PORT`, eliminando el acoplamiento entre módulos.

#### Ejemplo 3: Contratos de importación con `tsconfig.json` `paths` y `index.ts`

**Antes:** Imports relativos largos y frágiles cruzando fronteras internas:
```ts
import { PaginationDto } from '../paquetes/dto/pagination.dto';
import { EmailService } from '../usuarios/services/email.service';
```

**Después:** Alias en `tsconfig.json` + archivo barril `index.ts` por módulo (combinado con reglas de ESLint):
```json
// tsconfig.json (extracto)
{
  "compilerOptions": {
    "baseUrl": "./",
    "paths": {
      "@core/*": ["src/core/*"],
      "@shared/*": ["src/shared/*"],
      "@modules/*": ["src/modules/*"]
    }
  }
}
```
Ningún módulo puede importar `@modules/users/infrastructure/...`; solo puede importar desde `@modules/users` (su `index.ts` público).

#### Ejemplo 4: Whitelist estricta en filtros dinámicos (cierre de inyección SQL)

**Antes (`src/paquetes/paquetes.service.ts:77`):**
```ts
return mapeo[campo] || `p.${campo}`; // ⚠️ Si el campo no existe, interpola entrada del usuario en SQL
```

**Después (`modules/packages/infrastructure/persistence/package-filter.whitelist.ts`):**
```ts
const ALLOWED_PACKAGE_FILTERS = new Map<string, string>([
  ['active', 'p.activo'],
  ['favorite', 'p.favorito'],
  ['accessType', 'p.tipo_acceso'],
  ['currency', 'p.moneda'],
  ['wholesalerId', 'wholesaler.id'],
]);

export function resolvePackageFilterColumn(field: string): string {
  const column = ALLOWED_PACKAGE_FILTERS.get(field);
  if (!column) {
    throw new BadRequestException(`Filtro no permitido: ${field}`);
  }
  return column;
}
```

---

## 4. Catálogo detallado de mejoras y su justificación

### 4.1 Estructura y modularidad

| Mejora | Qué haría exactamente | Por qué hacerlo |
| --- | --- | --- |
| **Reorganizar por Bounded Contexts (`src/modules/*`)** | Agrupar `auth`, `users`, `packages`, `wholesalers`, `contact`, `media`, `documents` y `maintenance` con sus 4 capas internas (`domain`, `application`, `infrastructure`, `presentation`). | Alinea el código con el negocio (arquitectura gritante / *screaming architecture*) y permite que un desarrollador encuentre todo lo de un módulo en un solo lugar. |
| **Unificar `common/` y `utils/` en `core/` + `shared/`** | Mover configuración, DB, caché, logger, filtros e interceptores globales a `core/`; mover tipos puros, puertos y adaptadores comunes (Cloudinary, SMTP, `Pagination`) a `shared/`. | Elimina la ambigüedad actual donde hay interceptores en `common/interceptors/` y otros en `utils/`, o módulos completos viviendo en `common/`. |
| **Eliminar accesos cruzados a repositorios** | Prohibir que un módulo registre entidades ORM de otro en `TypeOrmModule.forFeature`. Cada módulo expone un puerto/fachada en su `index.ts`. | Evita que cambios en el esquema de `usuarios` o `contacto` rompan compilación o consultas en `paquetes` o `pdf`. |
| **Extraer Auth/Guards de `UsuariosModule`** | Crear `modules/auth/` (o `core/auth/`) con el verificador JWT y los guards (`JwtAuthGuard`, `RolesGuard`, `OptionalAuthGuard`) usando `@SetMetadata` + `Reflector`. | Hoy `CloudinaryModule`, `MayoristasModule`, `ContactoModule` y `PaquetesModule` importan `UsuariosModule` entero solo para proteger rutas. |
| **Eliminar `admin/` como contenedor de controladores dispersos** | Colocar los endpoints administrativos dentro de cada módulo dueño (`modules/users/presentation/controllers/admin-users.controller.ts`, `modules/maintenance/...`) bajo el prefijo `@Controller('admin/...')`. | `src/admin/` hoy es una cáscara que depende de `CleanupModule`, `UsuariosModule` y `QueueModule`; mover los controladores a su dominio respeta la cohesión funcional. |
| **Limpiar código muerto y assets impropios** | Borrar `src/usuarios/middleware/optional-auth.middleware.ts` (no usado), quitar `Paquete` de `MayoristasModule` y sacar `COTIZACIÓN EJEMPLO (1).pdf` de `src/assets/imagenes/`. | Reduce ruido cognitivo y evita empaquetar archivos de ejemplo innecesarios dentro de `dist/` en cada build. |

---

### 4.2 Clean Architecture y diseño de dominio

1. **Separar Entidades de Dominio de Entidades ORM:**
   - **Qué:** Mover todos los decoradores `@Entity`, `@Column`, `@ManyToMany` a `infrastructure/persistence/*.orm-entity.ts` y crear clases puras en `domain/entities/`.
   - **Por qué:** Rompe el acoplamiento directo con TypeORM, elimina el import circular parcheado de `src/entities/usuario.entity.ts` (las referencias entre agregados usan Value Objects de ID como `PackageId` o `UserId`) y hace testeables las reglas de negocio en milisegundos.

2. **Reemplazar la herencia de `SoftDeleteService<T>` por Composición + Repositorios concretos:**
   - **Qué:** Dejar de heredar `extends SoftDeleteService<T>` en `PaquetesService`, `UsuariosService` y `MayoristasService`; implementar repositorios por agregado detrás de puertos (`PackageRepositoryPort`, `UserRepositoryPort`).
   - **Por qué:** La herencia de un servicio genérico acoplado a `Repository<T>` expone métodos genéricos (`findAllWithDeleted`, `hardDelete`, `restore`) con tipos de TypeORM (`DeepPartial`, `FindManyOptions`) directamente en la API de los servicios de negocio.

3. **Convertir el modelo anémico en entidades y Value Objects con invariantes:**
   - **Qué:** Crear Value Objects (`Money`, `DateRange`, `PackageAccessType`, `GeoCoordinates`, `EmailAddress`) y métodos de dominio (`package.grantAccessTo(userId)`, `package.canBeViewedBy(userContext)`, `package.calculateDiscountedTotal()`).
   - **Por qué:** Centraliza las reglas de negocio en un solo lugar en lugar de duplicar validaciones entre DTOs, controladores y consultas SQL.

4. **Introducir Eventos de Dominio / Aplicación:**
   - **Qué:** Usar `@nestjs/event-emitter` (o un bus interno) para emitir `PackageAccessGrantedEvent`, `UserRegisteredEvent`, `PackageDeletedEvent`.
   - **Por qué:** `PaquetesService` ya no necesitará inyectar `PaquetesNotificacionService` ni preocuparse por si falló el servidor SMTP al autorizar un usuario; las notificaciones reaccionan de forma desacoplada (y idealmente asíncrona en cola).

---

### 4.3 Descomposición de God Classes

| Archivo actual | Problema | Descomposición propuesta |
| --- | --- | --- |
| `src/paquetes/paquetes.service.ts` (1,558 LOC) | Mezcla CRUD, queries paginadas, parsing de itinerarios, descarga HTTP, Cloudinary, autorización y stats. | Dividir en ~9 casos de uso pequeños (`CreatePackageUseCase`, `UpdatePackageUseCase`, `ListPublicPackagesUseCase`, etc.) + `ItineraryTextParser` + `PackageQueryRepository` (CQRS ligero para lecturas). |
| `src/excel/templates/paquete-excel.template.ts` (1,766 LOC) | Clase monolítica de plantilla, formato, estilos, validaciones y generación de workbook. | Separar en `ExcelThemeStyles`, `PackageExcelValidator`, `HeaderSectionBuilder`, `ItinerarySectionBuilder`, `PricingSectionBuilder` y `WorkbookRenderer`. |
| `src/usuarios/usuarios.service.ts` (539 LOC) | Mezcla Auth (login/JWT/reset/verify), CRUD de usuarios, perfil y seeding de admin. | Separar en módulo `auth/` (`RegisterUseCase`, `LoginUseCase`, `VerifyEmailUseCase`, `ResetPasswordUseCase`) y módulo `users/` (`UpdateProfileUseCase`, `ChangeUserRoleUseCase`, `ListUsersUseCase`). Mover el admin inicial a `database/seeds/`. |
| `src/usuarios/services/email.service.ts` (449 LOC) | Mezcla Nodemailer, anti-duplicado en RAM, queries a `Contacto` y plantillas HTML inline. | Extraer `SmtpMailerAdapter` en `shared/infrastructure/mailer/`, mover templates HTML a archivos/componentes dedicados y usar `ContactInfoPort` + caché en memoria acotada con TTL (o `Map` LRU) para evitar *memory leaks*. |
| `src/paquetes/paquetes.controller.ts` (351 LOC) | 2 controladores en un archivo y manipulación directa de `@Res()` Express para PDF/Excel. | Separar en `packages-public.controller.ts`, `packages-admin.controller.ts` y `packages-export.controller.ts`, usando `StreamableFile` de NestJS en lugar de `res.end()` manual. |

---

### 4.4 Escalabilidad y resiliencia (optimizado para costo \$0 y bajo CPU/RAM)

1. **Eliminar el `QueueInterceptor` global y limitar concurrencia solo en tareas pesadas (sin servicios externos):**
   - **Qué:** Quitar `APP_INTERCEPTOR: QueueInterceptor` de `AppModule` y `RequestQueueService`. Sustituirlos por dos mecanismos ligeros de costo \$0 detrás de `TaskQueuePort`:
     1. **Limitador de concurrencia en proceso (`p-limit` / semáforo liviano) + `@nestjs/event-emitter`:** Aplicar límite estricto (ej. `maxConcurrency = 1–2`) **únicamente** a operaciones costosas en CPU/red (subida por lotes de imágenes, generación de Excel/PDF), dejando libres `login`, consultas y CRUD ligeros.
     2. **Cola persistente opcional sobre MySQL 8 (si se requiere no perder tareas ante reinicios):** Una tabla `background_jobs` con un *poller* conservador (ej. cada 15–30 s para no cargar el CPU) usando `SELECT ... FOR UPDATE SKIP LOCKED` nativo de MySQL 8 y reintentos simples.
   - **Por qué:** Hoy todas las mutaciones HTTP compiten por 3 slots globales en RAM. Liberar las rutas ligeras mejora la latencia percibida sin gastar más CPU, y aislar solo las tareas pesadas evita que 5 exportaciones simultáneas saturen un servidor pequeño.

2. **Unificar `CacheModule` en memoria con límites estrictos de RAM y corregir el bug de TTL:**
   - **Qué:** Eliminar las 5 registraciones locales duplicadas de `CacheModule` y mantener **una única instancia global** en `core/cache/` (en memoria, costo \$0) con tope de elementos conservador (`max: 300`, evitando guardar buffers pesados) y corrigiendo todos los `ttl` a **milisegundos explícitos** (ej. `5 * 60 * 1000` en lugar de `300`). Complementar con cabeceras HTTP `Cache-Control` / `ETag` en endpoints públicos (`GET /paquetes/listado`, `GET /contacto`).
   - **Por qué:** Soluciona el bug actual donde `ttl: 300` expira en 0.3 segundos, evita cachés duplicadas en RAM y aprovecha la caché del navegador/CDN del cliente sin consumir memoria del servidor.

3. **Corregir RxJS deprecado (`toPromise()`) y `ScheduleModule` duplicado:**
   - **Qué:** Si algún interceptor usa RxJS, usar `lastValueFrom` (aunque el `QueueInterceptor` global debe desaparecer). Registrar `ScheduleModule.forRoot()` una sola vez en `AppModule` / `CoreModule`.
   - **Por qué:** `toPromise()` está deprecado en RxJS 7 y el doble `ScheduleModule.forRoot()` es innecesario.

4. **Cron dinámico en hora valle y streaming eficiente de memoria:**
   - **Qué:** En `MaintenanceModule` (`CleanupService`), registrar el cron dinámicamente usando `SchedulerRegistry` con `CLEANUP_HOUR` y `CLEANUP_MINUTE` en horario de menor tráfico, protegiéndolo con una bandera `isRunning` en memoria (y opcionalmente `GET_LOCK` / `RELEASE_LOCK` nativo de MySQL 8). Además, en exportaciones Excel/PDF, preferir streaming con `StreamableFile` para liberar memoria rápido en servidores con poca RAM.
   - **Por qué:** Actualmente `cleanup.config.ts` lee `CLEANUP_HOUR` y `CLEANUP_MINUTE`, pero `@Cron('0 2 * * *')` los ignora; evitar solapamientos y picos de RAM protege la estabilidad de una instancia mínima.

---

### 4.5 Base de datos y configuración

1. **Implementar infraestructura real de migraciones TypeORM:**
   - **Qué:** Crear `src/database/data-source.ts`, la carpeta `src/database/migrations/`, añadir scripts en `package.json` (`migration:generate`, `migration:run`, `migration:revert`) y habilitar `autoLoadEntities: true` en `TypeOrmModule.forRootAsync`.
   - **Por qué:** Hoy `README.md` afirma que el esquema va por migraciones, pero no existe ninguna. Sin migraciones versionadas, cada cambio de entidad en producción requiere SQL manual no rastreado en Git.

2. **Extraer el seeding del admin fuera del arranque:**
   - **Qué:** Eliminar `onModuleInit()` / `createMainAdmin()` de `UsuariosService`. Crear un comando CLI o script `pnpm run seed:admin` en `src/database/seeds/` que lea credenciales desde variables de entorno seguras.
   - **Por qué:** Evita race conditions cuando múltiples réplicas arrancan a la vez y elimina la contraseña hardcodeada `'admin123456'` en el código fuente.

3. **Configuración tipada (`registerAs`) y validada en arranque:**
   - **Qué:** Reemplazar los 8 archivos que acceden directo a `process.env` por namespaces tipados (`ConfigModule.forRoot({ load: [...], validate })`) usando `zod` o `joi`, moviendo también el parseo TLS/SSL de `AppModule` a `core/config/database.config.ts`.
   - **Por qué:** Aplica *fail-fast*: si falta `DB_TYPE`, `JWT_SECRET` o `FRONTEND_URL` en producción, la app falla en el segundo 0 con un mensaje claro, y los servicios reciben objetos tipados inmutables en lugar de strings crudos de `process.env`.

---

### 4.6 Seguridad y contratos API

1. **Corregir las configuraciones permisivas en `src/main.ts`:**
   - **CORS:** Reemplazar `origin: true` por una función whitelist basada en `FRONTEND_URL` (soportando lista separada por comas para múltiples orígenes legítimos).
   - **ValidationPipe:** Activar `whitelist: true`, `forbidNonWhitelisted: true` y crear DTOs explícitos para query params de filtrado/paginación en lugar de desactivar la protección globalmente.
   - **Límites de payload:** Bajar el límite global de Express a `1mb` o `2mb` y permitir payloads grandes solo en rutas específicas si realmente hiciera falta (nota: las imágenes ya deben ir por `multipart/form-data` con Multer y límites por archivo, no por JSON de 200 MB).

2. **Eliminar secretos hardcodeados y riesgos de inyección/SSRF:**
   - **JWT:** Exigir `JWT_SECRET` obligatorio (sin fallback `'viadca-secret-key-change-in-production'`).
   - **SQL Injection en filtros dinámicos:** Reemplazar el fallback ``p.${campo}`` / ``m.${campo}`` en `PaquetesService` y `MayoristasService` por una whitelist estricta que rechace campos desconocidos con `400 Bad Request`.
   - **Anti-SSRF en descarga de imágenes:** Validar que la URL entrante en `RemoteImageFetcher` use `https:`, pertenezca a dominios permitidos (por ejemplo `maps.googleapis.com` / `lh3.googleusercontent.com`), no resuelva a IPs privadas o de metadata (`127.0.0.0/8`, `10.0.0.0/8`, `169.254.169.254`), y tenga `timeout` + `maxContentLength` (ej. 10 MB).

3. **Versionado de API y documentación OpenAPI (Swagger):**
   - **Qué:** Habilitar `app.enableVersioning({ type: VersioningType.URI })` o prefijo `/api/v1` y documentar los DTOs con `@nestjs/swagger` en `/docs` (desactivable en producción si se desea).
   - **Por qué:** Permite evolucionar contratos sin romper al frontend y mantiene la documentación de endpoints sincronizada automáticamente con el código.

---

### 4.7 Observabilidad, calidad de código y testing

1. **Logging estructurado + `CorrelationId` + `ExceptionFilter` global:**
   - **Qué:** Reemplazar las 70 llamadas a `console.*` por `nestjs-pino` (logs JSON con redacción automática de `authorization`, `cookie`, `password`, `req.user.token`), añadir un middleware de `X-Correlation-Id` y un `AllExceptionsFilter` que formatee errores consistentemente (mapeando `DomainError` → HTTP status adecuado).
   - **Por qué:** Permite rastrear un error de principio a fin en producción sin filtrar datos sensibles en stdout.

2. **Health checks reales:**
   - **Qué:** Añadir `@nestjs/terminus` con endpoints `/health/live` y `/health/ready` verificando conexión a MySQL, memoria heap y espacio en disco.
   - **Por qué:** Permite detectar caídas o agotamiento de RAM de forma temprana en despliegues con recursos ajustados.

3. **Endurecer TypeScript y blindar fronteras automáticamente:**
   - **Qué:** Habilitar `"strict": true` (activando `noImplicitAny`, `strictBindCallApply`, `noFallthroughCasesInSwitch`) de forma gradual en `tsconfig.json`, configurar `eslint-plugin-boundaries` o `dependency-cruiser` en CI para prohibir imports entre capas inválidas o módulos privados, y limpiar `package.json` moviendo `@nestjs/cli`, `@swc/*`, `typescript` y `@types/*` a `devDependencies` (y removiendo `xlsx`, `nestjs-prometheus` y `crypto` si no se usan).
   - **Por qué:** Una arquitectura limpia sin reglas automatizadas en el linter se degrada con el tiempo; las fronteras deben fallar en CI, no depender solo de disciplina manual.

4. **Corregir Jest y construir una pirámide de testing real:**
   - **Qué:** Ajustar `jest.config.ts` para descubrir tanto `src/**/*.spec.ts` (unitarios) como `test/**/*.spec.ts` (integración/e2e). Cubrir primero entidades/políticas de dominio (sin mocks), luego casos de uso (con puertos *in-memory*) y finalmente adaptadores + e2e críticos (auth, acceso a paquetes privados, CRUD paquetes).
   - **Por qué:** Hoy `pnpm test` no ejecuta ni el único test unitario existente (`test/cleanup.service.spec.ts`), dejando el proyecto sin red de seguridad para refactorizar.

5. **Activar compilación rápida con SWC en `nest-cli.json` (opcional):**
   - **Qué:** `@swc/cli` (`^0.6.0`) y `@swc/core` (`^1.13.5`) ya están instalados en `package.json` (dentro de `dependencies`, por lo que deben moverse a `devDependencies`), pero actualmente **no están activados** (`nest-cli.json` compila con `tsc` por defecto y no existe `.swcrc`). Para activarlos:
     ```json
     {
       "compilerOptions": {
         "builder": "swc",
         "typeCheck": true
       }
     }
     ```
   - **Por qué y consideraciones en recursos mínimos:** Acelera drásticamente el arranque en desarrollo (`start:dev`) y los builds, pero requiere tener en cuenta dos puntos antes de habilitarlo:
     1. **Metadatos y circularidad:** Verificar `legacyDecorator` / `decoratorMetadata` (y compatibilidad de `import * as ...` / `esModuleInterop`) y resolver el import circular parcheado en `src/entities/usuario.entity.ts:53-54` antes de compilar producción con SWC.
     2. **RAM en hosting mínimo:** `"typeCheck": true` ejecuta `tsc --noEmit` en paralelo al build; va muy bien en local y CI, pero si se compila dentro de un servidor con RAM muy justa conviene correr el build con `typeCheck: false` en el servidor y validar tipos previamente en local/CI.

---

### 4.8 Convenciones y documentación

1. **Unificar idioma y estilo de naming:**
   - **Qué:** Adoptar **inglés técnico consistente** para carpetas, clases, puertos y métodos (`packages`, `users`, `wholesalers`, `contact`, `entities`, `dtos`), y usar `SnakeNamingStrategy` en TypeORM para la BD manteniendo un contrato JSON uniforme en la API (idealmente `camelCase`, versionado en `/api/v1` para no romper el frontend actual).
   - **Por qué:** Elimina la fricción actual (`paquetes/entidades/` vs. `entities/`, `mayoristas.entity.ts` plural vs. singular, mezcla `codigoUrl`/`precio_total`).

2. **ADRs (*Architecture Decision Records*) y actualización de `README.md`:**
   - **Qué:** Crear `docs/adr/` para registrar decisiones clave (ej. Modular Monolith, control de concurrencia sin servicios externos, caché en memoria acotada) y mantener `README.md` sincronizado con la implementación real (documentando `DB_TYPE`, variables reales y scripts de migración).

---

## 5. Propuesta de renombramiento de carpetas y componentes

Uno de los síntomas más visibles del acoplamiento actual es la **inconsistencia de nombres**: mezcla de español e inglés (`paquetes/entidades/` vs. `entities/`, `generar-url.util.ts`, `update-perfil.dto.ts`), entidades en plural (`Mayoristas`), servicios genéricos con nombres ambiguos (`UploadController`, `EmailService`, `CleanupController`) y sufijos que no distinguen entre un modelo de dominio, un esquema ORM y un caso de uso.

A continuación se detalla el **mapa completo de renombramiento** sobre la estructura propuesta en la [Sección 3.3](#33-estructura-de-carpetas-propuesta).

### 5.1 Convenciones de nombrado propuestas

1. **Idioma único (inglés técnico en código):** Todas las carpetas, nombres de archivo, clases, interfaces, enums, puertos y DTOs pasan a inglés consistente (`packages`, `users`, `wholesalers`, `contact`, `auth`, `media`, `documents`, `maintenance`), eliminando el *Spanglish* (`codigoUrl`, `esPublico`, `MonedaPaquete`, `UpdatePerfilDto`, `Mayoristas`).
2. **Casing estricto:**
   - **Carpetas y archivos:** `kebab-case` (ej. `create-package.use-case.ts`, `package-access.policy.ts`).
   - **Clases, interfaces, enums y type aliases:** `PascalCase` (ej. `TravelPackage`, `Wholesaler`, `StoragePort`).
   - **Tokens de inyección (`Symbol`) y constantes:** `SCREAMING_SNAKE_CASE` (ej. `PACKAGE_REPOSITORY`, `STORAGE_PORT`).
3. **Sufijos semánticos obligatorios por rol arquitectónico:**

   | Sufijo de archivo | Capa | Propósito |
   | --- | --- | --- |
   | `*.entity.ts` | Domain | Entidad de dominio pura (sin decoradores ORM) |
   | `*.vo.ts` | Domain | Value Object inmutable (`Money`, `PackageCode`, `DateRange`) |
   | `*.enum.ts` | Domain | Enumeración de dominio (`UserRole`, `Currency`, `PackageAccessType`) |
   | `*.policy.ts` | Domain | Reglas/políticas de negocio puras (`PackageAccessPolicy`) |
   | `*.error.ts` | Domain | Errores de negocio explícitos (`PackageNotFoundError`) |
   | `*.port.ts` | Application | Contrato/puerto de entrada o salida (`PackageRepositoryPort`, `StoragePort`) |
   | `*.use-case.ts` | Application | Un único caso de uso (`CreatePackageUseCase`) |
   | `*.mapper.ts` | Application / Infra | Traducción entre Dominio ↔ ORM / DTO de salida |
   | `*.orm-entity.ts` | Infrastructure | Entidad TypeORM con `@Entity` / `@Column` |
   | `*.repository.ts` | Infrastructure | Implementación concreta del puerto de repositorio |
   | `*.adapter.ts` | Infrastructure | Adaptador de servicio externo (`CloudinaryStorageAdapter`, `SmtpMailerAdapter`) |
   | `*.controller.ts` | Presentation | Controlador HTTP REST |
   | `*.dto.ts` | Presentation / App | DTO de entrada HTTP con `class-validator` o DTO de vista |
   | `*.guard.ts` / `*.decorator.ts` / `*.interceptor.ts` / `*.filter.ts` / `*.validator.ts` | Presentation / Core | Artefactos HTTP transversales |
   | `*.config.ts` | Core | Namespace `registerAs()` validado |
   | `*.template.ts` | Infrastructure / Docs | Plantillas de correo o reportes |
   | `*.module.ts` / `index.ts` | Módulo | Ensamblado DI y única API pública exportada del módulo |

4. **Reglas adicionales:**
   - **Singular en entidades y modelos:** `Wholesaler` en lugar de `Mayoristas` (el plural solo aplica a colecciones/rutas/carpetas de módulos).
   - **Puertos agnósticos al proveedor:** `StoragePort` y `MailerPort` en lugar de `CloudinaryService` o `EmailService` dentro de módulos de negocio.
   - **Sin colisiones de nombres:** `@CurrentUser()` en lugar de `@User()`, `TravelPackage` en lugar de `Package` (evita confusión con palabras reservadas/contextos de Node).
   - **1 clase/responsabilidad por archivo:** Separar `auth.dto.ts` (4 DTOs) y `paquetes.controller.ts` (2 controladores) en archivos individuales.

---

### 5.2 Renombramiento de carpetas (Antes → Después)

| Carpeta actual | Nueva ubicación propuesta | Acción | Motivo |
| --- | --- | --- | --- |
| `src/entities/` | `src/modules/<modulo>/infrastructure/persistence/` | **Dividir y mover** | Cada módulo debe ser dueño exclusivo de sus tablas y entidades ORM |
| `src/entities/base/` | `src/core/database/` | **Renombrar / Mover** | `SoftDeleteEntity` es infraestructura de persistencia transversal |
| `src/paquetes/` | `src/modules/packages/{domain,application,infrastructure,presentation}/` | **Reestructurar y traducir** | Separar negocio, aplicación, ORM y controladores en inglés |
| `src/paquetes/entidades/` | `src/modules/packages/domain/entities/` + `.../infrastructure/persistence/` | **Dividir y traducir** | Corrige inconsistencia `entidades/` vs. `entities/` y separa dominio de ORM |
| `src/paquetes/dto/` | `src/modules/packages/presentation/dtos/` (y `pagination.dto.ts` → `src/shared/application/`) | **Mover y limpiar** | `PaginationDto` es transversal; los DTOs de paquete pertenecen a `presentation/` |
| `src/paquetes/templates/` | `src/shared/infrastructure/mailer/templates/` (o `packages/infrastructure/notifications/templates/`) | **Mover** | Las plantillas de correo forman parte del adaptador de notificaciones |
| `src/usuarios/` | `src/modules/auth/` + `src/modules/users/` | **Dividir** | Separa autenticación/JWT/recuperación (`auth`) de gestión de usuarios/perfil (`users`) |
| `src/usuarios/guards/` | `src/modules/auth/presentation/guards/` (o `src/core/auth/guards/`) | **Mover** | Los guards de autenticación/roles no deben obligar a importar `UsuariosModule` |
| `src/usuarios/decorators/` | `src/modules/auth/presentation/decorators/` | **Mover** | Cohesión con el contexto de autenticación |
| `src/usuarios/middleware/` | — | **Eliminar** | Solo contiene `optional-auth.middleware.ts`, código muerto sin uso |
| `src/usuarios/services/` | `src/shared/infrastructure/mailer/` | **Mover** | `EmailService` es un adaptador transversal de correo, no pertenece a usuarios |
| `src/usuarios/dto/` | `src/modules/auth/presentation/dtos/` + `src/modules/users/presentation/dtos/` | **Dividir y traducir** | Alinear cada DTO con su módulo (`auth` vs. `users`) |
| `src/mayoristas/` | `src/modules/wholesalers/{domain,application,infrastructure,presentation}/` | **Reestructurar y traducir** | Aplicar Clean Architecture y lenguaje único |
| `src/contacto/` | `src/modules/contact/{domain,application,infrastructure,presentation}/` | **Reestructurar y traducir** | Encapsular contacto y exponer `ContactInfoPort` |
| `src/cloudinary/` | `src/modules/media/` + `src/shared/infrastructure/storage/` | **Dividir por rol** | Separar endpoints admin (`media`) del adaptador técnico (`storage`) |
| `src/excel/` | `src/modules/documents/excel/` | **Mover y modularizar** | Agrupar generación de documentos bajo un contexto coherente |
| `src/pdf/` | `src/modules/documents/pdf/` | **Mover y desacoplar** | Eliminar acceso directo a `Repository<Paquete>` |
| `src/admin/` y `src/admin/controllers/` | Controladores repartidos en `users/`, `maintenance/` y `core/tasks/` | **Eliminar módulo cáscara** | Los endpoints `/admin/*` pertenecen a los módulos dueños de cada recurso |
| `src/common/` | `src/core/` + `src/shared/` + `src/modules/maintenance/` | **Dividir** | Separa infraestructura transversal (`core`), primitivas (`shared`) y dominio de limpieza (`maintenance`) |
| `src/common/config/` | `src/core/config/` | **Consolidar** | Unificar toda la configuración validada en un solo lugar |
| `src/common/validators/` | `src/shared/presentation/validators/` | **Mover** | Validadores reutilizables de entrada HTTP |
| `src/utils/` | `src/core/http/` + `src/modules/packages/domain/` | **Eliminar carpeta cajón de sastre** | Evita duplicar interceptores con `common/` y ubica `generarCodigo` en su dominio |
| `src/assets/imagenes/` | `src/assets/images/` | **Renombrar y depurar** | Estandarizar idioma y remover `COTIZACIÓN EJEMPLO (1).pdf` del build |
| `test/` | `test/{unit,integration,e2e}/` | **Reorganizar** | Separar pruebas unitarias rápidas, integración y end-to-end |

---

### 5.3 Renombramiento de componentes, archivos y símbolos

#### A. Raíz y Bootstrap

| Ruta actual | Símbolo actual | Nueva ruta propuesta | Nuevo símbolo | Acción / Motivo |
| --- | --- | --- | --- | --- |
| `src/main.ts` | `bootstrap` | `src/main.ts` | `bootstrap` | Mantener ubicación; adelgazar delegando config a `core/` |
| `src/app.module.ts` | `AppModule` | `src/app.module.ts` | `AppModule` | Extraer setup de TypeORM/SSL a `core/database/database.module.ts` |
| `src/app.controller.ts` | `AppController` | `src/core/health/health.controller.ts` | `HealthController` | Reemplazar saludo genérico por health checks (`@nestjs/terminus`) |
| `src/app.service.ts` | `AppService` | — | — | Eliminar servicio trivial (`getHello()`) |

#### B. Entidades y Enums (`src/entities/*` y `src/paquetes/entidades/*`)

| Ruta actual | Símbolo actual | Nueva ruta propuesta | Nuevo símbolo | Acción / Motivo |
| --- | --- | --- | --- | --- |
| `src/entities/base/soft-delete.entity.ts` | `SoftDeleteEntity` | `src/core/database/base-soft-delete.orm-entity.ts` | `BaseSoftDeleteOrmEntity` | Distinguir claramente que es una clase base ORM |
| `src/entities/usuario.entity.ts` | `Usuario` | `src/modules/users/domain/entities/user.entity.ts` + `.../infrastructure/persistence/user.orm-entity.ts` | `User` / `UserOrmEntity` | Separar entidad de dominio pura y esquema ORM; elimina el import circular |
| `src/entities/usuario.entity.ts` | `UsuarioRol` | `src/modules/users/domain/enums/user-role.enum.ts` | `UserRole` | Extraer enum a archivo propio en inglés |
| `src/paquetes/entidades/paquete.entity.ts` | `Paquete` | `src/modules/packages/domain/entities/travel-package.entity.ts` + `.../infrastructure/persistence/package.orm-entity.ts` | `TravelPackage` / `PackageOrmEntity` | Unificar ubicación e idioma; convertir en Aggregate Root con invariantes |
| `src/paquetes/dto/create-paquete.dto.ts` | `MonedaPaquete` | `src/modules/packages/domain/enums/currency.enum.ts` | `Currency` | Un enum de dominio no debe vivir dentro de un DTO HTTP |
| `src/entities/destino.entity.ts` | `Destino` | `src/modules/packages/domain/entities/destination.entity.ts` + `.../persistence/destination.orm-entity.ts` | `Destination` / `DestinationOrmEntity` | Mover bajo el agregado `packages` |
| `src/entities/hotel.entity.ts` | `Hotel` | `src/modules/packages/domain/entities/hotel.entity.ts` + `.../persistence/hotel.orm-entity.ts` | `Hotel` / `HotelOrmEntity` | Mover bajo el agregado `packages` |
| `src/entities/itinerario.entity.ts` | `Itinerario` | `src/modules/packages/domain/entities/itinerary.entity.ts` + `.../persistence/itinerary.orm-entity.ts` | `Itinerary` / `ItineraryOrmEntity` | Mover bajo el agregado `packages` |
| `src/entities/imagen.entity.ts` | `Imagen` | `src/modules/packages/domain/entities/package-image.entity.ts` + `.../persistence/package-image.orm-entity.ts` | `PackageImage` / `PackageImageOrmEntity` | Evitar ambigüedad con `UploadImageDto` o futuras imágenes de otros módulos |
| `src/entities/mayoristas.entity.ts` | `Mayoristas` | `src/modules/wholesalers/domain/entities/wholesaler.entity.ts` + `.../persistence/wholesaler.orm-entity.ts` | `Wholesaler` / `WholesalerOrmEntity` | Corregir nombre en plural (`Mayoristas` → singular `Wholesaler`) |
| `src/entities/contacto.entity.ts` | `Contacto` | `src/modules/contact/domain/entities/contact-info.entity.ts` + `.../persistence/contact-info.orm-entity.ts` | `ContactInfo` / `ContactInfoOrmEntity` | Nombre descriptivo del recurso único de contacto |
| `src/entities/queue-task-history.entity.ts` | `QueueTaskHistory`, `TaskStatus` | `src/core/tasks/background-job.orm-entity.ts` *(o eliminar)* | `BackgroundJobOrmEntity` / `JobStatus` | Simplificar o eliminar si solo se usa limitador en proceso |

#### C. Módulo `paquetes` → `src/modules/packages/`

| Ruta actual | Símbolo actual | Nueva ruta propuesta | Nuevo símbolo | Acción / Motivo |
| --- | --- | --- | --- | --- |
| `src/paquetes/paquetes.module.ts` | `PaquetesModule` | `src/modules/packages/packages.module.ts` | `PackagesModule` | Renombrar módulo y añadir `index.ts` público |
| `src/paquetes/paquetes.controller.ts` | `PaquetesPublicController` | `src/modules/packages/presentation/controllers/packages-public.controller.ts` | `PackagesPublicController` | 1 controlador por archivo |
| `src/paquetes/paquetes.controller.ts` | `PaquetesController` | `src/modules/packages/presentation/controllers/packages-admin.controller.ts` + `packages-export.controller.ts` | `PackagesAdminController`, `PackagesExportController` | Separar administración CRUD de endpoints de exportación |
| `src/paquetes/paquetes.service.ts` | `PaquetesService` | `src/modules/packages/application/use-cases/*.use-case.ts` + `.../application/services/itinerary-text.parser.ts` | `CreatePackageUseCase`, `UpdatePackageUseCase`, `ListPublicPackagesUseCase`, etc. | Descomponer la *God Class* de 1,558 líneas en casos de uso |
| `src/paquetes/paquetes-notificacion.service.ts` | `PaquetesNotificacionService` | `src/modules/packages/infrastructure/listeners/package-access-granted.listener.ts` | `PackageAccessGrantedListener` | Reaccionar a eventos de dominio usando `MailerPort` |
| `src/paquetes/templates/paquete-acceso.template.ts` | `PaqueteAccesoEmailData`, `generarEmailAccesoPaquete` | `src/modules/packages/infrastructure/templates/package-access-email.template.ts` | `PackageAccessEmailData`, `buildPackageAccessEmailHtml` | Estandarizar idioma y prefijo de constructor HTML |
| `src/paquetes/dto/create-paquete.dto.ts` | `CreatePaqueteDto` | `src/modules/packages/presentation/dtos/create-package.dto.ts` | `CreatePackageDto` | Traducir y alinear con `presentation/dtos/` |
| `src/paquetes/dto/update-paquete.dto.ts` | `UpdatePaqueteDto` | `src/modules/packages/presentation/dtos/update-package.dto.ts` | `UpdatePackageDto` | Traducir y alinear con `presentation/dtos/` |
| `src/paquetes/dto/create-destino.dto.ts` | `CreateDestinoDto` | `src/modules/packages/presentation/dtos/create-destination.dto.ts` | `CreateDestinationDto` | Traducir |
| `src/paquetes/dto/create-hotel.dto.ts` | `CreateHotelDto` | `src/modules/packages/presentation/dtos/create-hotel.dto.ts` | `CreateHotelDto` | Mover a `presentation/dtos/` |
| `src/paquetes/dto/update-hotel.dto.ts` | `UpdateHotelDto` | `src/modules/packages/presentation/dtos/update-hotel.dto.ts` | `UpdateHotelDto` | Mover a `presentation/dtos/` |
| `src/paquetes/dto/create-imagen.dto.ts` | `CreateImagenDto` | `src/modules/packages/presentation/dtos/create-package-image.dto.ts` | `CreatePackageImageDto` | Evitar ambigüedad con `UploadImageDto` |
| `src/paquetes/dto/update-imagen.dto.ts` | `UpdateImagenDto` | `src/modules/packages/presentation/dtos/update-package-image.dto.ts` | `UpdatePackageImageDto` | Consistencia con `CreatePackageImageDto` |
| `src/paquetes/dto/paquete-list.dto.ts` | `PaqueteListDto` | `src/modules/packages/application/dtos/package-admin-summary.dto.ts` | `PackageAdminSummaryDto` | Distinguir claramente la proyección admin de la pública |
| `src/paquetes/dto/paquete-public-list.dto.ts` | `PaquetePublicListDto` *(interface)* | `src/modules/packages/application/dtos/package-public-summary.dto.ts` | `PackagePublicSummaryDto` | Unificar estilo y distinguir vista pública |
| `src/paquetes/dto/pagination.dto.ts` | `PaginationDto`, `PaginatedResponse` | `src/shared/presentation/dtos/pagination-query.dto.ts` + `src/shared/domain/paginated-result.ts` | `PaginationQueryDto`, `PaginatedResult` | Sacar la paginación fuera de `paquetes/` (hoy la importan `usuarios` y `mayoristas`) |

#### D. Módulo `usuarios` → `src/modules/auth/`, `src/modules/users/` y `src/shared/`

| Ruta actual | Símbolo actual | Nueva ruta propuesta | Nuevo símbolo | Acción / Motivo |
| --- | --- | --- | --- | --- |
| `src/usuarios/usuarios.module.ts` | `UsuariosModule` | `src/modules/auth/auth.module.ts` + `src/modules/users/users.module.ts` | `AuthModule`, `UsersModule` | Separar identidad/autenticación de gestión de usuarios |
| `src/usuarios/usuarios.controller.ts` | `UsuariosController` | `src/modules/auth/presentation/controllers/auth.controller.ts` + `src/modules/users/presentation/controllers/profile.controller.ts` | `AuthController`, `ProfileController` | Separar `/login`, `/register`, `/reset-password` de `/profile` |
| `src/usuarios/usuarios.service.ts` | `UsuariosService` | `src/modules/auth/application/use-cases/*.use-case.ts` + `src/modules/users/application/use-cases/*.use-case.ts` | `LoginUseCase`, `RegisterUserUseCase`, `UpdateProfileUseCase`, etc. | Eliminar servicio mixto de 539 líneas y sacar `createMainAdmin()` a `seeds/` |
| `src/usuarios/usuarios.service.ts` | `JwtPayload` | `src/modules/auth/domain/types/jwt-payload.type.ts` | `JwtPayload` | Extraer tipo compartido a `auth` |
| `src/usuarios/services/email.service.ts` | `EmailService` | `src/shared/application/ports/mailer.port.ts` + `src/shared/infrastructure/mailer/smtp-mailer.adapter.ts` | `MailerPort`, `SmtpMailerAdapter` | Desacoplar SMTP de `usuarios` y de `Repository<Contacto>` |
| `src/usuarios/guards/auth.guard.ts` | `AuthGuard` | `src/modules/auth/presentation/guards/jwt-auth.guard.ts` | `JwtAuthGuard` | Nombre explícito del mecanismo de autenticación |
| `src/usuarios/guards/admin.guard.ts` | `AdminGuard` | `src/modules/auth/presentation/guards/roles.guard.ts` + `.../decorators/roles.decorator.ts` | `RolesGuard` + `@Roles(UserRole.ADMIN)` | Reemplazar guard rígido de un solo rol por guard RBAC reutilizable |
| `src/usuarios/guards/optional-auth.guard.ts` | `OptionalAuthGuard` | `src/modules/auth/presentation/guards/optional-jwt-auth.guard.ts` | `OptionalJwtAuthGuard` | Consistencia con `JwtAuthGuard` |
| `src/usuarios/decorators/user.decorator.ts` | `User` | `src/modules/auth/presentation/decorators/current-user.decorator.ts` | `CurrentUser` | Evitar colisión de nombres con la entidad `User` |
| `src/usuarios/middleware/optional-auth.middleware.ts` | `OptionalAuthMiddleware` | — | — | **Eliminar** (código muerto no importado; ya existe `OptionalJwtAuthGuard`) |
| `src/usuarios/dto/auth.dto.ts` | `LoginDto`, `ForgotPasswordDto`, `ResetPasswordDto`, `VerifyEmailDto` | `src/modules/auth/presentation/dtos/{login,forgot-password,reset-password,verify-email}.dto.ts` | Mismos nombres en 4 archivos | Aplicar 1 DTO por archivo |
| `src/usuarios/dto/create-usuario.dto.ts` | `CreateUsuarioDto` | `src/modules/auth/presentation/dtos/register-user.dto.ts` | `RegisterUserDto` | Refleja el caso de uso real (registro público) |
| `src/usuarios/dto/update-perfil.dto.ts` | `UpdatePerfilDto` | `src/modules/users/presentation/dtos/update-profile.dto.ts` | `UpdateProfileDto` | Traducir al inglés |
| `src/usuarios/dto/update-usuario-rol.dto.ts` | `UpdateUsuarioRolDto` | `src/modules/users/presentation/dtos/update-user-role.dto.ts` | `UpdateUserRoleDto` | Traducir al inglés |

#### E. Módulos `mayoristas` → `src/modules/wholesalers/` y `contacto` → `src/modules/contact/`

| Ruta actual | Símbolo actual | Nueva ruta propuesta | Nuevo símbolo | Acción / Motivo |
| --- | --- | --- | --- | --- |
| `src/mayoristas/mayoristas.module.ts` | `MayoristasModule` | `src/modules/wholesalers/wholesalers.module.ts` | `WholesalersModule` | Traducir y quitar `Paquete` no usado de `forFeature` |
| `src/mayoristas/mayoristas.controller.ts` | `MayoristasController` | `src/modules/wholesalers/presentation/controllers/wholesalers.controller.ts` | `WholesalersController` | Traducir y ubicar en `presentation/` |
| `src/mayoristas/mayoristas.service.ts` | `MayoristasService` | `src/modules/wholesalers/application/use-cases/*.use-case.ts` + `.../infrastructure/persistence/typeorm-wholesaler.repository.ts` | `CreateWholesalerUseCase`, `ListWholesalersUseCase`, `TypeOrmWholesalerRepository` | Descomponer CRUD, stats y filtros whitelisted |
| `src/mayoristas/dto/create-mayorista.dto.ts` | `CreateMayoristaDto` | `src/modules/wholesalers/presentation/dtos/create-wholesaler.dto.ts` | `CreateWholesalerDto` | Traducir |
| `src/mayoristas/dto/update-mayorista.dto.ts` | `UpdateMayoristaDto` | `src/modules/wholesalers/presentation/dtos/update-wholesaler.dto.ts` | `UpdateWholesalerDto` | Traducir |
| `src/contacto/contacto.module.ts` | `ContactoModule` | `src/modules/contact/contact.module.ts` | `ContactModule` | Traducir y exportar `CONTACT_INFO_PORT` |
| `src/contacto/contacto.controller.ts` | `ContactoController` | `src/modules/contact/presentation/controllers/contact.controller.ts` | `ContactController` | Traducir |
| `src/contacto/contacto.service.ts` | `ContactoService` | `src/modules/contact/application/use-cases/{get,upsert}-contact-info.use-case.ts` | `GetContactInfoUseCase`, `UpsertContactInfoUseCase` | Separar lectura pública de mutación administrativa |
| `src/contacto/dto/contacto.dto.ts` | `ContactoDto` | `src/modules/contact/presentation/dtos/upsert-contact-info.dto.ts` | `UpsertContactInfoDto` | Nombrar según intención del endpoint |

#### F. Media y Documentos (`cloudinary`, `excel`, `pdf`)

| Ruta actual | Símbolo actual | Nueva ruta propuesta | Nuevo símbolo | Acción / Motivo |
| --- | --- | --- | --- | --- |
| `src/cloudinary/cloudinary.module.ts` | `CloudinaryModule` | `src/modules/media/media.module.ts` + `src/shared/infrastructure/storage/storage.module.ts` | `MediaModule`, `StorageModule` | Desacoplar el proveedor Cloudinary del dominio de carga |
| `src/cloudinary/upload.controller.ts` | `UploadController` | `src/modules/media/presentation/controllers/media.controller.ts` | `MediaController` | Nombre alineado con el módulo `media` |
| `src/cloudinary/cloudinary.service.ts` | `CloudinaryService` | `src/shared/application/ports/storage.port.ts` + `src/shared/infrastructure/storage/cloudinary-storage.adapter.ts` | `StoragePort`, `CloudinaryStorageAdapter` | Aplicar Inversión de Dependencias (DIP) |
| `src/cloudinary/cloudinary.config.ts` | `CloudinaryProvider` | `src/core/config/cloudinary.config.ts` + `src/shared/infrastructure/storage/cloudinary.provider.ts` | `cloudinaryConfig`, `CloudinaryProvider` | Eliminar `process.env` directo y validar en arranque |
| `src/cloudinary/multer.config.ts` | `multerConfig` | `src/modules/media/presentation/config/upload-multer.config.ts` | `uploadMulterOptions` | Configuración HTTP específica de `presentation/` |
| `src/cloudinary/dto/upload-image.dto.ts` | `UploadImageDto` | `src/modules/media/presentation/dtos/upload-image.dto.ts` | `UploadImageDto` | Ubicar en `presentation/dtos/` |
| `src/excel/excel.module.ts` + `src/pdf/pdf.module.ts` | `ExcelModule`, `PdfModule` | `src/modules/documents/documents.module.ts` | `DocumentsModule` | Consolidar generación de reportes/cotizaciones |
| `src/excel/excel.service.ts` | `ExcelService` | `src/modules/documents/excel/package-excel.generator.ts` | `PackageExcelGenerator` | Nombre preciso (generador de documento) |
| `src/excel/services/excel-data-formatter.service.ts` | `ExcelDataFormatterService` | `src/modules/documents/excel/package-excel-data.formatter.ts` | `PackageExcelDataFormatter` | Cohesión con el generador Excel |
| `src/excel/templates/paquete-excel.template.ts` | `PaqueteExcelTemplate` | `src/modules/documents/excel/builders/*.builder.ts` + `excel-theme.styles.ts` | `HeaderSectionBuilder`, `ItinerarySectionBuilder`, `PricingSectionBuilder` | Romper archivo de 1,766 líneas en builders pequeños |
| `src/excel/config/template.config.ts` | `EXCEL_TEMPLATE_CONFIG` | `src/modules/documents/excel/excel-template.config.ts` | `EXCEL_TEMPLATE_CONFIG` | Ubicar junto a los builders de Excel |
| `src/pdf/pdf.service.ts` | `PdfService` | `src/modules/documents/pdf/package-pdf.generator.ts` | `PackagePdfGenerator` | Recibir datos vía puerto/DTO, no consultar `Repository<Paquete>` |

#### G. Módulo `admin` → redistribuido en cada contexto

| Ruta actual | Símbolo actual | Nueva ruta propuesta | Nuevo símbolo | Acción / Motivo |
| --- | --- | --- | --- | --- |
| `src/admin/admin.module.ts` | `AdminModule` | — | — | **Eliminar** módulo contenedor sin dominio propio |
| `src/admin/controllers/admin-usuarios.controller.ts` | `AdminUsuariosController` | `src/modules/users/presentation/controllers/admin-users.controller.ts` | `AdminUsersController` | Mover al módulo dueño de usuarios |
| `src/admin/cleanup.controller.ts` | `CleanupController` | `src/modules/maintenance/presentation/controllers/maintenance.controller.ts` | `MaintenanceController` | Consistencia de carpeta y nombre del módulo |
| `src/admin/controllers/admin-queue.controller.ts` | `AdminQueueController` | `src/core/tasks/admin-tasks.controller.ts` *(o eliminar)* | `AdminTasksController` | Mantener solo si se conserva la cola ligera en MySQL 8 |

#### H. Transversales (`common/` y `utils/`) → `core/`, `shared/` y `maintenance/`

| Ruta actual | Símbolo actual | Nueva ruta propuesta | Nuevo símbolo | Acción / Motivo |
| --- | --- | --- | --- | --- |
| `src/common/services/soft-delete.service.ts` | `SoftDeleteService` | — | — | **Eliminar**; reemplazar herencia por repositorios explícitos |
| `src/common/cleanup.module.ts` | `CleanupModule` | `src/modules/maintenance/maintenance.module.ts` | `MaintenanceModule` | Sacar módulo de negocio/mantenimiento fuera de `common/` |
| `src/common/services/cleanup.service.ts` | `CleanupService` | `src/modules/maintenance/application/use-cases/run-cleanup.use-case.ts` + `.../infrastructure/schedulers/cleanup.scheduler.ts` | `RunCleanupUseCase`, `CleanupScheduler` | Separar lógica de limpieza del trigger `@Cron` y evitar solapamientos (`isRunning` / `GET_LOCK` MySQL) |
| `src/common/config/cleanup.config.ts` | `CleanupConfig`, `DEFAULT_CLEANUP_CONFIG`, `getCleanupConfig` | `src/core/config/cleanup.config.ts` | `cleanupConfig` (`registerAs`) | Unificar con `ConfigService` validado |
| `src/common/queue.module.ts` | `QueueModule` | `src/core/tasks/tasks.module.ts` | `TasksModule` | Reemplazar cola global HTTP por limitador ligero / MySQL 8 opcional |
| `src/common/services/request-queue.service.ts` | `RequestQueueService`, `TaskMetadata` | `src/shared/application/ports/task-queue.port.ts` + `src/core/tasks/in-memory-task-runner.adapter.ts` | `TaskQueuePort`, `InMemoryTaskRunner` | Limitar concurrencia únicamente en tareas pesadas (sin bloquear rutas HTTP ligeras) |
| `src/common/interceptors/queue.interceptor.ts` | `QueueInterceptor` | — | — | **Eliminar** interceptor global cuello de botella |
| `src/common/decorators/skip-queue.decorator.ts` | `SKIP_QUEUE_KEY`, `SkipQueue` | — | — | **Eliminar** junto con `QueueInterceptor` |
| `src/common/services/queue-history-cleanup.service.ts` | `QueueHistoryCleanupService` | `src/modules/maintenance/infrastructure/schedulers/job-audit-cleanup.scheduler.ts` *(o eliminar)* | `JobAuditCleanupScheduler` | Depurar tabla `background_jobs` solo si se usa cola persistente en MySQL |
| `src/common/dto/queue-task.dto.ts` | `QueueTaskHistoryFilterDto`, `QueueTaskStatsDto` | `src/core/tasks/dtos/task-stats.dto.ts` *(o eliminar)* | `TaskStatsDto` | Conservar solo si se mantienen métricas de tareas en BD |
| `src/common/validators/security.validator.ts` | `IsNoSQLInjection`, `IsCleanText` | `src/shared/presentation/validators/safe-text.validator.ts` | `IsSafeText` | Renombrar y quitar falsa sensación de seguridad SQLi basada en regex (usar consultas parametrizadas + whitelists) |
| `src/utils/large-payload.interceptor.ts` | `LargePayloadInterceptor` | `src/core/http/interceptors/payload-limit.interceptor.ts` | `PayloadLimitInterceptor` | Centralizar interceptores HTTP en `core/http/` |
| `src/utils/debug-body.interceptor.ts` | `DebugBodyInterceptor` | — | — | **Eliminar** (riesgo de exponer payloads/datos sensibles en logs) |
| `src/utils/generar-url.util.ts` | `generarCodigo` | `src/modules/packages/domain/value-objects/package-code.vo.ts` | `PackageCode` (`PackageCode.generate()`) | Convertir utilidad suelta en Value Object del dominio de paquetes |

#### I. Assets y Tests

| Ruta actual | Símbolo / Archivo | Nueva ruta propuesta | Nuevo nombre | Acción / Motivo |
| --- | --- | --- | --- | --- |
| `src/assets/imagenes/logo.png` | Recurso gráfico | `src/assets/images/logo.png` | `logo.png` | Idioma uniforme |
| `src/assets/imagenes/COTIZACIÓN EJEMPLO (1).pdf` | PDF de ejemplo | `docs/samples/sample-quote.pdf` *(o eliminar)* | `sample-quote.pdf` | No empaquetar archivos de ejemplo en `dist/assets/` |
| `test/cleanup.service.spec.ts` | Suite unitaria de limpieza | `test/unit/modules/maintenance/run-cleanup.use-case.spec.ts` | `run-cleanup.use-case.spec.ts` | Ordenar por tipo de test (`unit/` vs. `e2e/`) |
| `test/app.e2e-spec.ts` | Suite e2e | `test/e2e/app.e2e-spec.ts` | `app.e2e-spec.ts` | Separar pruebas E2E de unitarias |
| `test/jest-e2e.json` | Config Jest E2E | `test/jest-e2e.json` | `jest-e2e.json` | Acompañar con `jest.config.ts` que descubra `test/unit/` y `src/**/*.spec.ts` |

---

### 5.4 Nota de compatibilidad al renombrar (cero *breaking changes*)

Renombrar carpetas, clases y DTOs en el backend **no debe romper ni la base de datos MySQL ni los clientes frontend actuales**:

1. **Base de datos intacta — con una excepción importante.** Renombrar la *clase* (`Mayoristas` → `WholesalerOrmEntity`) no altera ninguna tabla, siempre que `@Entity('mayoristas')` y los `@Column({ name: '...' })` explícitos se conserven. Eso sí es gratis.

   > [!WARNING]
   > **`SnakeNamingStrategy` no pertenece a esta lista.** La redacción original lo ofrecía como una alternativa equivalente a poner `name:` en cada columna, y no lo es: estas entidades **no** llevan `name:` en las columnas en camelCase, así que activar la estrategia cambia la columna que la aplicación consulta — `codigoUrl` pasa a buscarse como `codigo_url`. Contra el esquema actual, eso rompe todas las consultas a `paquetes` y `hoteles`.
   >
   > Por eso la reestructuración del esquema es su propia fase, con migración escrita a mano y ventana de mantenimiento: ver [Fase 1](#fase-1--reestructuración-de-la-base-de-datos-). «Cero *breaking changes*» vale para los renombrados de TypeScript, no para la convención de nombres en la base de datos.
2. **Rutas HTTP compatibles:** Los controladores nuevos conservan temporalmente los prefijos existentes (`@Controller('paquetes')`, `@Controller('usuarios')`, `@Controller('mayoristas')`) mientras se introduce `/api/v1/...`.
3. **Ejecución segura en Git:** Realizar los renombramientos por módulo (uno por PR) usando `git mv` en un commit separado de la refactorización de lógica, para conservar el `git blame` e historial de cada archivo.

---

## 6. Plan de migración incremental (Roadmap por fases)

No se reescribe nada desde cero. Cada fase deja la aplicación desplegable y el
contrato de la API intacto, salvo donde se diga lo contrario de forma explícita.

### Estado de las fases

| Fase | Qué resuelve | Estado |
| --- | --- | --- |
| **0 — Estabilización y seguridad** | Cerrar brechas sin tocar arquitectura | ✅ **Terminada** |
| **1 — Reestructuración de la base de datos** | Esquema coherente, migraciones, datos conservados | ⏸ **Aplazada** por decisión; todo preparado |
| **2 — Fundaciones y fronteras** | `shared/`, logger, health, `paths`, linter de fronteras | ✅ **Terminada** |
| **3 — Módulos piloto** | Validar Clean Architecture con riesgo bajo | ⏸ |
| **4 — Descomposición del core** | Desmontar las God Classes | ⏸ |
| **5 — Concurrencia y recursos** | Proteger CPU/RAM sin servicios extra | ⏸ |

---

### Fase 0 — Estabilización y seguridad ✅

Cerró las brechas de seguridad y configuración sin mover una sola carpeta. El
detalle, bloque por bloque, está en [`BACKLOG_FASE0.md`](BACKLOG_FASE0.md).

Resultado: `JWT_SECRET` obligatorio sin fallback, CORS con whitelist, payload
acotado, defensa anti-SSRF en las descargas remotas, listas blancas de columnas
para filtros y ordenamientos, `whitelist: true` en el `ValidationPipe`,
configuración validada con zod al arrancar, una sola caché, el cron de limpieza
arreglado, cero `console.*` en código de aplicación y 72 pruebas donde antes no
se ejecutaba ninguna.

**Tres lecciones que cambian el resto del plan:**

1. **Las métricas de tamaño empeoraron, no mejoraron.** `paquetes.service.ts`
   pasó de 1,558 a 1,601 líneas. Cerrar agujeros en una God Class la engorda;
   solo la Fase 4 la reduce. Conviene no confundir «más seguro» con «mejor
   estructurado».
2. **Un test que nunca se ejecutó no es una red de seguridad.** Al arreglar la
   configuración de jest, el único spec existente resultó estar roto. Toda fase
   posterior necesita pruebas *antes* de mover código, no después.
3. **La documentación mentía en cuatro puntos verificables** (CORS, payload,
   TTL de caché, `whitelist`). Cada fase termina corrigiendo lo que afirma el
   README, o vuelve a pasar.

---

### Fase 1 — Reestructuración de la base de datos 🔜

**Se adelanta al resto a propósito.** En el plan original esto era un detalle
dentro de «Fundaciones»; es su propia fase porque es la única irreversible y la
única que puede destruir datos de producción.

| | |
| --- | --- |
| **Objetivo** | Esquema en `snake_case`, tipos correctos, índices, migraciones versionadas — **conservando los datos de producción**. |
| **Riesgo** | Alto: pérdida de datos irreversible si se ejecuta mal. |
| **Ventana** | Requiere parar la aplicación. No hay despliegue progresivo posible. |

**Por qué no hay despliegue progresivo.** Activar `SnakeNamingStrategy` hace que
la aplicación consulte `codigo_url` donde la base de datos todavía tiene
`codigoUrl`. El esquema y el código tienen que cambiar en el mismo despliegue:
cualquiera de los dos por separado rompe todas las consultas a `paquetes` y
`hoteles`.

**Por qué las migraciones van a mano.** `typeorm migration:generate` **no
detecta renombrados**: para `codigoUrl → codigo_url` emite `DROP COLUMN` +
`ADD COLUMN`, que vacía la columna. Con datos en producción eso es pérdida
irreversible. Los renombrados usan `RENAME COLUMN`.

**Ya está listo y comiteado:**

- `src/database/data-source.ts` — DataSource para la CLI, con el mismo parseo de TLS que la app.
- `src/database/probes/pre-restructure-probe.ts` — nueve sondeos de solo lectura. Detecta las columnas en camelCase leyendo `information_schema` en vez de fiarse de un inventario a mano, y **imprime los nombres reales de las claves foráneas**, que TypeORM genera con hash y no se pueden adivinar.
- `src/database/drafts/restructure.draft.ts` — la migración escrita a mano, fuera del glob de migraciones para que `migration:run` no la toque.
- `src/database/drafts/entities-snake-case.patch` — los nueve archivos de código que acompañan a la migración. Verificado: typecheck, build y las 72 pruebas pasan con el parche aplicado.

**Decisiones tomadas (18 dic 2026):**

- **`queue_task_history` se elimina**, no se migra. Su histórico guardaba un uuid
  en una columna `int`, así que no es interpretable.
- **`contacto` → `configuracion_contacto`.** Guarda una sola fila de
  configuración, no un listado de mensajes.
- **La fase queda aplazada**: no hay espejo de producción montado, así que los
  sondeos no se han ejecutado.

> [!WARNING]
> **Borrar `queue_task_history` cambia el orden de las fases.** Esa tabla la
> escribe el `QueueInterceptor` global; eliminarla mientras el interceptor sigue
> activo hace fallar la aplicación en la primera petición que intente registrar.
> **Retirar el interceptor deja de ser trabajo de la Fase 5 y pasa a ser
> requisito previo de esta migración.** Es la única dependencia que va en
> sentido contrario al orden de las fases, y conviene no perderla de vista.

**Orden de ejecución:** restaurar espejo → `pnpm run db:probe` → completar el
borrador con los nombres reales de las FKs → baseline → aplicar el parche →
ensayar en el espejo (`run`, recuentos, `revert`, `run`) → backup → ventana de
mantenimiento.

**Criterio de éxito:** los recuentos por tabla coinciden antes y después; el
`revert` restaura el esquema anterior; ninguna consulta de la aplicación falla
contra el esquema nuevo.

> **Lo que el `down()` no recupera:** `queue_task_history.usuarioId` estaba
> declarada `int` mientras `usuarios.id` es un uuid, así que nunca contuvo nada
> utilizable. El `up` la descarta y la recrea como `char(36)`; el `revert` la
> deja en `NULL`. Es la única asimetría, y es deliberada.

---

### Fase 2 — Fundaciones y fronteras ✅

| Entregado | Detalle |
| --- | --- |
| `src/shared/` | `StoragePort`, `MailerPort`, `CachePort` y `ResultadoPaginado`. Clases abstractas, no interfaces: Nest necesita un valor en tiempo de ejecución como token, y con una interfaz haría falta `@Inject()` con un token de texto en cada consumidor. |
| `src/infrastructure/` | Un adaptador por puerto, y `InfrastructureModule` (global) como **único** sitio que sabe qué tecnología hay detrás de cada uno. |
| Logging estructurado | `nestjs-pino` con redacción de campos sensibles, `x-request-id` propagado y health silenciado. |
| Health checks | `@nestjs/terminus`: `/health/live`, `/health/ready` y `/health`. |
| `tsconfig` `paths` | `@core/*`, `@shared/*`, `@infra/*`, con `tsc-alias` para que el JS emitido funcione. |
| Fronteras en el linter | `no-restricted-imports`, verificado con violaciones deliberadas. |

**Criterio de éxito, cumplido:** cero dependencias directas a Cloudinary o
Nodemailer fuera de `infrastructure/`, comprobado con grep; y el linter falla
ante un import que cruce una frontera, comprobado introduciendo tres
violaciones y viendo que las marca las tres.

**Lo que se verificó de verdad**, porque el typecheck no alcanza:

- Se arrancó el `dist` compilado: `InfrastructureModule`, `LoggerModule`,
  `TerminusModule` y `HealthModule` inicializan y los tres enlaces
  puerto→adaptador se resuelven. Lo único que falla es MySQL, que no existe en
  el entorno de desarrollo local.
- Se inspeccionó el JS emitido: `tsc-alias` convierte `@shared/...` en rutas
  relativas. Sin ese paso, `node dist/main` fallaría al resolver los alias —
  `tsc` no los reescribe.

**Dos decisiones que conviene conocer:**

1. **`eslint-plugin-boundaries` se descartó.** Era la herramienta recomendada en
   la sección 7, y se instaló, pero no se consiguió que marcara una violación
   deliberada: ni con la API v7 (`boundaries/dependencies` con `policies`), ni
   probando media docena de formas de `boundaries/elements`. Una frontera que no
   se puede demostrar que falla es peor que ninguna, porque da una seguridad que
   no existe. En su lugar va `no-restricted-imports`, que es más tosco pero se
   verifica en segundos — y de hecho **encontró dos violaciones reales** nada
   más activarse.
2. **`src/cloudinary/` queda excluida de la regla.** Que importe el SDK de
   Cloudinary no es una violación: *es* la integración. Lo que falta es moverla
   a `infrastructure/`, y eso es trabajo de la Fase 3, porque su
   `upload.controller.ts` es presentación y la carpeta no se puede mover entera
   sin partirla antes.

**El `EmailService` se quedó a medias, a propósito.** Ya no crea el transporte
—eso es del adaptador— pero sigue teniendo 451 líneas donde conviven plantillas
HTML, decisiones de a quién se escribe y una consulta a la tabla de contacto.
Partirlo es la Fase 4.

---

### Fase 3 — Módulos piloto

Validar el patrón con los módulos de menor riesgo antes de tocar el core:
`contacto`, `mayoristas` y `cloudinary` → `modules/{contact,wholesalers,media}/`
con sus cuatro capas.

Y extraer `auth` (JWT + guards) de `usuarios`, que es la causa de que otros
módulos importen `UsuariosModule` **solo** para usar los guards.

**Criterio de éxito:** ningún módulo importa `UsuariosModule` por los guards; el
contrato HTTP no cambia (mismas rutas, mismo JSON).

---

### Fase 4 — Descomposición del core

La fase cara: `paquetes` (1,601 líneas), `usuarios`, la plantilla de Excel
(1,767) y el PDF.

| Acción | Estado | Detalle |
| --- | --- | --- |
| Separar `users` de `auth` | ✅ hecho | Se adelantó a la Fase 3, junto con `mayoristas` y `contacto` en cuatro capas. No había import circular: el acoplamiento era que cinco módulos importaban `UsuariosModule` solo por los guards. |
| Desacoplar `PdfService` | ✅ hecho | Ya no inyecta `Repository<Paquete>`: recibe el paquete cargado. `PdfModule` dejó de registrar `TypeOrmModule`. |
| Dividir `paquete-excel.template.ts` | ✅ hecho | **1.767 → 203**, en ocho módulos: estilos (354), hoja de detalles (363), cabecera y pie (327), primitivas de dibujo (205), secciones de contenido (185), formateo (165), el libro (158) y marca (60). Con la salida intacta: las cinco instantáneas pasaron sin tocarlas en los cinco cortes. |
| Descomponer `paquetes.service.ts` | ✅ hecho | **1.601 → 191.** Primero salieron las reglas de acceso, las imágenes, las fechas, los valores por defecto y los campos actualizables; luego los 7 repositorios se fueron tras dos puertos. Eso lo dejó en 1.416, y ahí se acabó lo que da de sí extraer: el resto era coordinación. El último paso fue partirlo en un caso de uso por archivo, siguiendo la costura que ya marcaban los dos controladores. De paso se fueron 114 líneas de código muerto (`remove`, `findAllPaquetes`, `removeImage`), que ya lo estaba en `main`. |

**Requisito previo, no negociable:** cobertura de pruebas sobre el
comportamiento actual *antes* de mover nada. Lección 2 de la Fase 0.

**Y en esta fase se incumplió, con consecuencias.** La plantilla de Excel se
troceó una primera vez sin una sola prueba encima. Al convertir los métodos de
estilos en funciones sueltas quedaron **diez llamadas diciendo `this.`**, que en
una función suelta es `undefined`: durante cinco commits, **cualquier
exportación a Excel lanzaba un TypeError**. Pasó por dos agujeros a la vez:
`noImplicitThis` está apagado, así que `tsc` no dijo nada, y las 281 pruebas que
había no tocaban ese camino. El typecheck y el build limpios eran ciertos y aun
así no significaban que el Excel funcionara.

Lo encontró el arnés de caracterización en cuanto se escribió, que es justo lo
que el requisito previo pedía desde el principio. La moraleja no es «escribir
más pruebas»: es que **un refactor sin pruebas de su salida no es verificable**,
por mecánico que parezca el cambio.

**Criterio de éxito:** archivos por debajo de 250–300 líneas; cero imports
circulares; más del 70 % de cobertura en `domain/` y `application/`.

**Cómo quedó `paquetes` al cerrar la descomposición** (1.601 líneas en un
archivo → 1.787 repartidas en nueve, más 518 de reglas puras en ocho archivos
de `domain/`):

| Archivo | Líneas | Qué hace |
| --- | --- | --- |
| `paquetes.service.ts` | 191 | Ciclo de vida: `softDelete`, `restore`, `hardDelete`, `createImage`. |
| `application/crear-paquete.service.ts` | 230 | `create`, con su transacción. |
| `application/actualizar-paquete.service.ts` | 177 | `update`. |
| `application/listado-paquetes.service.ts` | 239 | `findAllPaginated` y sus dos listas blancas. |
| `application/paquetes-consultas.service.ts` | 165 | El resto de consultas de administración. |
| `application/paquetes-publico.service.ts` | 321 | El catálogo público. |
| `application/ensamblaje-paquete.service.ts` | 166 | Lo que `create` y `update` comparten. |
| `application/imagenes-paquete.service.ts` | 260 | Imágenes y Cloudinary. |
| `application/cache-paquetes.service.ts` | 38 | Invalidación del listado público. |
| `domain/` (8 archivos) | 518 | Reglas puras, sin Nest ni TypeORM. |

**El patrón que acabó usándose en todo el módulo de Excel**, y que no era el
previsto: cada función **recibe la fila en la que empieza y devuelve en cuál
termina**. Lo natural parecía una clase dueña del cursor y la hoja, pero eso
obligaba a reescribir los 184 sitios que tocaban `this.currentRow` y
`this.worksheet`. El trato de la fila por parámetro salía casi gratis —15
llamadas— y ya estaba en uso en la hoja de detalles. Cuando al final quedaban
solo 65 sitios y la clase volvía a ser viable, ya no era la respuesta: habría
metido un segundo patrón donde el módulo entero usaba uno.

**Código muerto retirado en la fase: 334 líneas**, todas muertas ya en `main`. De
`paquetes`: `remove` (82), `findAllPaquetes` (29), `removeImage` (3). Del Excel:
`addClientInfo` (34), `getColorsByCategory` (23), `buildModernItinerario` (23),
`addRichTextContent` (12), `addCustomDataValidation` (10), `addAdvancedMetadata`
(8), `addSimpleChart` (7), `generatePDF` (3). Las dos secciones de Excel las
destapó el linter al quedarse como imports sin usar tras extraerlas: **la hoja
principal nunca ha pintado un itinerario ni los datos del cliente**. El
itinerario sí sale, pero en la segunda hoja.

Dos siguen por encima de 300: `paquetes-publico.service.ts` (321) y el
controlador (359). El primero se partiría sacando `findAllForUser`; el segundo
es un controlador, que es donde el criterio importa menos.

**El corte no lo elegí yo: lo marcaban los controladores.** `PaquetesPublicController`
usaba exactamente cinco métodos y `PaquetesController` los otros doce, y el
grupo público resultó no llamar a ninguno de escritura. La separación ya existía
de hecho; lo único que faltaba era que se notara en los archivos.

**Lo que el compilador cazó al partirlo, y conviene no olvidar.** `PaquetesService`
hereda de `SoftDeleteService`, que trae su propio `findOne` devolviendo
`T | null`. El `findOne` de paquetes era un **override** que lanza 404. Al
llevárselo al servicio de consultas, las llamadas pasaron a resolverse contra el
del padre: un paquete inexistente habría devuelto `null` en vez de 404, sin que
nada fallara. Lo salvó que el `null` rompía un tipo más abajo. Queda fijado en
`test/paquetes-consultas.spec.ts`, y comprobado por mutación: al quitar el
`throw`, tres de las cuatro pruebas fallan.

**Lección de esta fase, y es la razón de que el requisito previo exista.**
Dos «simplificaciones obvias» resultaron no serlo, y en ambos casos lo que lo
demostró fue comparar las dos implementaciones por fuerza bruta **antes** de
sustituir nada:

- El ternario anidado de `prepareImagesForSave` parecía reducirse a «si no es
  cloudinary, `null`». De 80 combinaciones de entrada, **32 difieren**: cuando
  el valor existente es `''` o `undefined`, el original devuelve ese valor. Para
  TypeORM `undefined` significa «no toques la columna» y `null` significa
  «ponla a NULL», así que la simplificación habría empezado a escribir en la
  base de datos donde antes no se escribía.
- El recorte de canales de `lightenColor` sí resultó equivalente (0 de 64
  combinaciones difieren), pero mi razonamiento sobre por qué lo era estaba
  equivocado: creía que un hex inválido propagaría `NaN`, y lo que ocurre es que
  los operadores de bits lo convierten en 0.

En los dos casos la conclusión correcta salió de ejecutar el código, no de
leerlo.

---

### Fase 5 — Concurrencia y recursos ✅

| Acción | Estado |
| --- | --- |
| Acotar listados grandes | ✅ `limit` tope 100, `noPagination` tope 1000. Se comprueba entre contar y traer: el conteo ya está hecho, así que no cuesta una consulta extra, y corta antes de cargar las filas en memoria, que es justo lo que se quería impedir. |
| Retirar el `QueueInterceptor` global | ✅ Retirado entero, con su servicio, su módulo, su entidad y los cinco endpoints de `/admin/queue`. Sustituido por un limitador propio en las tareas pesadas. |
| `Cache-Control` | ✅ Interceptor global con el defecto en `no-store` y cuatro rutas que optan por cachear. |

#### Lo que la cola hacía de verdad, que no era lo que esta tabla decía

La acción decía «hoy encola **todas** las peticiones, incluidas las ligeras».
Es falso, y conviene dejarlo escrito porque cambia qué había que proteger.
`queue.interceptor.ts` decidía así:

```ts
const shouldEnqueue = !skip && method !== 'GET';
```

**Solo encolaba métodos mutadores.** De las dos exportaciones, las dos son
`GET`, así que **la cola nunca las frenó**; y `GET pdf/:id` lleva además
`@SkipThrottle()`, con lo que no tenía ni cola ni límite de tasa: era la ruta
más cara y la menos protegida de la aplicación. Lo único pesado que la cola sí
acotaba eran las subidas de imágenes, que van por `POST`.

De ahí el orden en que se hizo: **primero el limitador, después el retiro**.
Quitar la cola antes habría dejado las subidas de imágenes sin tope ninguno
entre peticiones, aunque fuera por un commit.

Y de ahí también los números elegidos: imágenes a **3**, el mismo
`maxConcurrency` que tenía el `RequestQueueService`, para no cambiar el
comportamiento de producción en el mismo paso en que se cambia el mecanismo;
exportaciones a **2**, que es protección nueva donde no había ninguna.

#### Por qué un limitador propio y no `p-limit`

El `p-limit@7` que esta guía recomendaba es `type: module`, y el proyecto es
CommonJS: la última versión que se puede `require` es la **3.1.0, de 2020**.
Entre fijar una dependencia abandonada en un major viejo y escribir ochenta
líneas que se pueden probar, se tomó lo segundo, que es la alternativa que la
propia tabla de herramientas ya contemplaba («o semáforo nativo en TS»).

`src/common/concurrency/limitador.ts` limita cuántas tareas corren a la vez y
pone el resto en cola, en orden de llegada. **No** rechaza por cola llena, a
diferencia del servicio que sustituye, que devolvía error pasadas 200: acotar la
*entrada* ya lo hace el `@Throttle` de cada ruta, y limitar dos veces lo mismo
solo daría dos sitios donde mirar cuando algo se atasque.

#### Lo que se verificó ejecutando, no leyendo

- **El `finally` es lo que impide el bloqueo.** Sustituirlo por tres sentencias
  seguidas (`const r = await tarea(); liberar(); return r;`) deja dos pruebas
  colgadas hasta agotar el tiempo: una tarea que falla no devuelve su hueco y el
  limitador se cierra solo, poco a poco, hasta quedar mudo.
- **Mi explicación del riesgo de anidar era falsa.** Escribí que una tanda
  anidada con tope tres se bloquearía esperando un hueco que ella misma retiene,
  y la prueba lo desmintió: retiene uno, le quedan dos, y sus hijas pasan de una
  en una. El bloqueo necesita que **todos** los huecos estén en manos de tandas
  —tres administradores subiendo a la vez con tope tres—, y entonces es
  permanente. El riesgo es real, pero no por el motivo que yo había dado; las
  dos mitades están pinchadas en `test/limitador.spec.ts`.
- **El cableado no lo ve el compilador.** Los limitadores se inyectan con
  tokens de texto (`@Inject('LIMITADOR_EXPORTACIONES')`), así que una errata
  pasa el typecheck entero. Comprobado cambiándolo a `'LIMITADOR_EXPORTACIONE'`:
  `tsc --noEmit` devuelve **0 errores** y `test/concurrency.module.spec.ts`
  falla **2 pruebas**. Por eso esa suite existe.
- **La superficie HTTP cambió solo donde debía.** Diff de los decoradores de
  ruta, `@UseGuards` y `@HttpCode` de todos los controladores, antes y después:
  desaparecen exactamente las 5 rutas de `admin/queue` y sus 5 `@UseGuards`, y
  **ninguna línea más** de las 125.
- **`entities-snake-case.patch` ya no aplica.** Comprobado con
  `git apply --check`: falla en `src/app.module.ts` y en los tres archivos de la
  cola que ya no existen. Está anotado en el borrador y en el LEEME de la
  migración, porque es un paso que la Fase 1 daba por hecho.

#### Lo que el limitador de exportaciones no hace

Conviene no venderlo como lo que no es. Construir un libro de ExcelJS o un PDF
de pdfkit es trabajo de CPU en el único hilo de Node: dos exportaciones a la vez
no corren en paralelo, se turnan en los `await`. El tope acota la **memoria**
—cada exportación mantiene su buffer entero en RAM— y hace que un pico quede en
cola en vez de amontonar veinte libros a medio construir.

**Que una exportación no bloquee el `login` mientras corre exige un
`worker_thread`, y eso no se ha hecho.** El criterio de éxito de abajo está
cumplido a medias y es honesto decirlo: un pico ya no amontona trabajo sin
límite, pero una sola exportación en curso sigue ocupando el hilo.

#### `Cache-Control`: el defecto es no almacenar

Hasta ahora la aplicación **no enviaba ninguna cabecera de caché**, y eso no
significa «no cachear». Ante una respuesta a un `GET` sin `Cache-Control` ni
`Expires`, un intermediario puede aplicar su propia heurística y guardarla
igualmente. Entre las rutas sin cabecera había listados de administración y
documentos con precios.

Así que el interceptor global escribe `no-store` y cachear **se pide ruta a
ruta**. El sentido contrario —cachear por defecto y excluir a mano— pone el
fallo del lado caro: olvidar una exclusión expone datos, olvidar una inclusión
solo deja de ahorrar trabajo.

| Ruta | Política | Por qué |
| --- | --- | --- |
| `GET /paquetes/listado` | `public, max-age=300` | No mira la identidad: su respuesta es idéntica para todo el mundo. Los 300 s son los mismos 5 min de su caché en memoria, para que las dos capas caduquen a la vez. |
| `GET /contacto` | `public, max-age=300` | Configuración del sitio, igual para cualquiera. Mismo TTL que el servicio. |
| `GET /resenas` | `public, max-age=3600` | Igual para cualquiera, y solo cambia una vez al mes ([sección 8](#8-reseñas-de-google)). |
| `GET /paquetes/:codigoUrl` | `private, max-age=60, must-revalidate` + `Vary` | **Su cuerpo depende de quién pregunta.** |
| Todo lo demás | `no-store` | Incluidas las exportaciones y las rutas de administración. |

**Por qué `:codigoUrl` es privada y no pública.** Lleva `OptionalAuthGuard`, así
que la misma URL devuelve cosas distintas: para un paquete privado, un usuario
autorizado recibe 200 con el cuerpo y un visitante anónimo recibe 403. Con
`public`, una caché compartida habría guardado el 200 del autorizado y se lo
habría servido a cualquiera. El `Vary` nombra `Authorization` **y** `Cookie`
porque `extraerToken` lee la cabecera y, si no la hay, la cookie `access_token`:
con una sola de las dos, la otra vía quedaría sin distinguir.

**Cómo el interceptor se equivoca siempre del lado seguro.** Escribe `no-store`
*antes* de ejecutar el handler y solo lo sustituye por la política declarada si
el handler **termina bien**. De ahí salen solos tres casos fáciles de pasar por
alto: un 500 en una ruta cacheable no se queda cacheado cinco minutos; las
exportaciones, que escriben en `@Res()` y ya han mandado las cabeceras cuando el
interceptor vuelve a mirar, salen con `no-store`; y una ruta nueva que no declare
nada tampoco se cachea por descuido. Los métodos mutadores no admiten política
aunque alguien decore el controlador entero.

Verificado **por mutación**, con 31 pruebas (16 unitarias y 15 que levantan un
Nest de verdad y leen las cabeceras por HTTP con supertest):

| Mutación | Pruebas que fallan |
| --- | --- |
| Quitar la guarda de `headersSent` | 1 |
| Poner la cabecera conservadora *después* del handler | 10 |
| Dejar pasar los métodos mutadores | 5 |

#### Un agujero de autorización que esto destapó, y que ya está cerrado

Al clasificar las rutas para decidir la política salió esto: **diez rutas `GET`
de administración no llevaban ningún guard** —ocho de listado y consulta, más las
dos exportaciones—.

```
GET /admin/paquetes                GET /admin/mayoristas
GET /admin/paquetes/:id            GET /admin/mayoristas/:id
GET /admin/paquetes/deleted/list   GET /admin/mayoristas/deleted/list
GET /admin/paquetes/stats/overview GET /admin/mayoristas/stats/overview
GET /admin/paquetes/excel/:id
GET /admin/paquetes/pdf/:id
```

No había `@UseGuards` en el método, **ni en la clase**, y el único guard global
es `ThrottlerGuard`, que solo limita el ritmo. `findAll` devolvía el listado
completo —privados incluidos— y `findOne` devolvía además
`usuariosAutorizadosIds`; las dos exportaciones entregaban documentos con precios
a quien pidiera la URL.

**No lo introdujo este refactor:** comprobado contra `git archive main`, en
`main` estaban exactamente igual de abiertas (el controlador de mayoristas vivía
entonces en `src/mayoristas/mayoristas.controller.ts`, con las mismas cuatro
rutas sin guard).

**Cómo se cerró** —en la rama `fix/cierra-rutas-admin-sin-guard`, aparte de la
Fase 5, porque cambia un contrato HTTP y no es trabajo de caché—:
`@UseGuards(AdminGuard)` **a nivel de clase** sobre `PaquetesController`
(`admin/paquetes`) y `MayoristasController` (`admin/mayoristas`), y fuera los
doce decoradores sueltos que lo repetían método a método. Puesto en la clase, una
ruta nueva nace cerrada en lugar de nacer abierta y depender de que alguien se
acuerde del decorador, que es exactamente cómo se abrió este agujero. Ninguna de
las dos clases tiene rutas que deban seguir siendo públicas: el catálogo anónimo
vive en `PaquetesPublicController`, que es otra clase y no se tocó.

**Verificado por mutación**, con 40 pruebas que levantan un Nest de verdad
(`test/admin-guard.e2e.spec.ts`) con los controladores reales, el `AdminGuard`
real y un `TokenService` falso, sin base de datos. Cada una de las diez rutas se
pide cuatro veces: sin credenciales (401), con un token inventado (401), con
token válido de rol `usuario` (403) y con token de administrador (200 — esto
último para que un guard que rechazara siempre no pasara por bueno).

| Mutación | Pruebas que fallan |
| --- | --- |
| Quitar el guard de clase de `PaquetesController` | 18 |
| Quitar el guard de clase de `MayoristasController` | 12 |
| Que `AdminGuard` deje de mirar el rol | 10 |

**Riesgo que queda, y que no se pudo comprobar desde aquí:** si el frontend de
administración hoy pide estas rutas **sin** mandar la cookie `access_token` ni la
cabecera `Authorization: Bearer`, dejará de funcionar en cuanto esto se
despliegue. No hay acceso al repositorio del frontend desde este repo, así que no
está verificado: lo único que consta por escrito es que
`README_EXPORTACION.md` ya pedía «confirmar previamente con el frontend» ese
mismo punto para `excel/:id` y `pdf/:id`, y esa confirmación no está registrada en
ningún sitio. Queda como comprobación pendiente antes de desplegar, no como algo
resuelto.

La capa de caché, por su parte, sigue dejando esas rutas en `no-store`, y la
prueba —`admin/paquetes … NO declara política`— se conserva: una ruta de
administración autenticada tampoco debería cachearse en intermediarios.

**Criterio de éxito:** un pico de exportaciones no bloquea `login` ni las
consultas de lectura (**parcial**: acotado, no eliminado — ver arriba); el cron
no se solapa (ya resuelto en la Fase 0 con un guard, pendiente `GET_LOCK` si
llega a haber más de una instancia).

---

### Dependencias entre fases

```
Fase 0 ✅
   │
   ├──► Fase 2 ✅ ──► Fase 3 ✅ ──► Fase 4 ✅ ──► Fase 5 🔄
   │
   └──► [retirar QueueInterceptor] ✅  ──►  Fase 1 (BD) ⏸
            (trozo de la Fase 5)                 ▲
                                                 └── necesita: espejo de producción
```

La Fase 2 no depende de la Fase 1, así que avanza mientras aquella está
aplazada. Dos restricciones:

1. **La Fase 2 no toca entidades.** Si lo hiciera, el parche de la Fase 1
   dejaría de aplicar.
2. ~~**La Fase 1 ya no puede ir antes que el trozo de la Fase 5** que retira el
   `QueueInterceptor`~~ **Resuelto.** El interceptor ya no existe, así que la
   única dependencia que iba en sentido contrario al orden de las fases queda
   cerrada y la Fase 1 solo espera al espejo de producción. Lo que sí dejó
   pendiente: **`entities-snake-case.patch` hay que regenerarlo**, porque sus
   hunks tocan archivos de la cola que ya no están.

---

## 7. Herramientas y librerías recomendadas

| Necesidad | Recomendación | Compatibilidad / Notas |
| --- | --- | --- |
| Validación de configuración | `zod` | **Hecho en la Fase 0:** `ConfigModule.forRoot({ validate })` con fallo rápido que lista todo lo que falta. |
| Logging estructurado | `nestjs-pino` + `pino-http` | Logs JSON rápidos, bajo overhead en CPU/RAM, `correlationId` y redacción de campos sensibles |
| Control de concurrencia ligero | ~~`p-limit`~~ → **semáforo nativo en TS** | **Hecho en la Fase 5**, con la segunda opción: `p-limit@7` es `type: module` y el proyecto es CommonJS, así que la última versión instalable sería la 3.1.0 (2020). `src/common/concurrency/limitador.ts`, sin dependencias nuevas. |
| Caché unificada en memoria | `@nestjs/cache-manager` + `cache-manager` | **Hecho en la Fase 0:** una sola instancia global, TTL en milisegundos. Ojo: `max` **no es una opción válida** en `cache-manager` v7 (comprobado en los tipos instalados); acotar el tamaño exige configurar el store Keyv. |
| Eventos internos | `@nestjs/event-emitter` | Desacopla notificaciones y efectos secundarios entre módulos en el mismo proceso |
| Health checks | `@nestjs/terminus` | Endpoints `/health/live` y `/health/ready` (MySQL, heap y disco) |
| Documentación API | `@nestjs/swagger` | Contratos OpenAPI vivos desde DTOs y controladores |
| Gobierno de arquitectura | `eslint-plugin-boundaries` y `dependency-cruiser` | Impide en CI violaciones a Clean Architecture y dependencias circulares |
| Convención de BD | `typeorm-naming-strategies` (`SnakeNamingStrategy`) | Instalado y configurado **en un parche sin aplicar** (Fase 1). Activarlo sin haber migrado el esquema rompe todas las consultas a `paquetes` y `hoteles`. |
| Compilación rápida *(opcional)* | `@swc/cli` + `@swc/core` | Ya instalados; mover a `devDependencies` y activar en `nest-cli.json` (vigilar RAM de `typeCheck`) |

> Gracias al uso de `CachePort` y `TaskQueuePort`, el sistema funciona hoy con **cero costo adicional en infraestructura** (Node.js + MySQL 8), pero deja abierta la puerta para conectar adaptadores externos en el futuro sin modificar el dominio ni los casos de uso.

---

## 8. Reseñas de Google

> [!WARNING]
> **Guardar estas reseñas va contra los términos de Google. Hay que decidirlo
> antes de poner la clave en producción.** Los
> [términos de Google Maps Platform](https://cloud.google.com/maps-platform/terms)
> prohíben copiar y guardar reseñas (3.2.3.a) y cachear contenido (3.2.3.b). De
> lo que guarda este módulo, las
> [normas de la Places API](https://developers.google.com/maps/documentation/places/web-service/policies)
> solo permiten el `place_id`. El riesgo es que Google suspenda la clave o el
> proyecto. El módulo las guarda porque es lo que se pidió y porque sin
> guardarlas no hay histórico. La alternativa está en
> [8.5](#85-la-alternativa-que-sí-cumple-los-términos).

`src/resenas/` trae de Google la ficha del negocio una vez al mes, acumula las
reseñas en MySQL y las sirve al frontend. Tiene las cuatro capas de los pilotos
de la Fase 3, con dos puertos: `ResenasGooglePort` y `ResenasRepositoryPort`.

| Ruta | Quién | Qué hace |
| --- | --- | --- |
| `GET /resenas?page=1&limit=10` | Cualquiera | Devuelve `{ data, pagination, resumen }`. `limit` llega a 100. |
| `POST /admin/resenas/sincronizar` | Administrador | Sincroniza ya. 200 con el recuento, 409 si ya hay una en curso, 502 con el motivo si falla Google, 503 sin credenciales. |

### 8.1 Puesta en producción

**En este orden**, porque la aplicación no migra al arrancar:

1. **Google Cloud:** habilitar la **Places API (New)** y crear una clave
   restringida a esa API. El módulo gasta una llamada al mes; hay 1 000 gratis.
2. **Migración, antes de desplegar.** Con las variables `DB_*` de producción en el
   entorno, que mandan sobre `.env`:

   ```bash
   pnpm run migration:run
   ```

   Al revés no se cae nada más, pero `GET /resenas` responde 500 hasta que se
   ejecute (comprobado arrancando sin las tablas).
3. **Variables de entorno**, las dos opcionales:

   | Variable | Qué es |
   | --- | --- |
   | `GOOGLE_PLACES_API_KEY` | La clave del paso 1. |
   | `GOOGLE_PLACE_ID` | El identificador del negocio, `ChIJ…`. Sale del [buscador de Google](https://developers.google.com/maps/documentation/places/web-service/place-id). |

   Si falta alguna, la aplicación arranca igual, lo avisa una vez en el log y no
   llama a Google. Si falta `GOOGLE_PLACE_ID`, además, `GET /resenas` devuelve la
   lista vacía con la forma de siempre.

> [!CAUTION]
> `migration:revert` borra las dos tablas y con ellas el histórico, que **no se
> puede recuperar**: Google no vuelve a entregar las reseñas antiguas.

### 8.2 Google solo entrega 5 reseñas

Confirmado en la
[referencia de la API](https://developers.google.com/maps/documentation/places/web-service/reference/rest/v1/places):
`reviews` trae 5 como mucho, **por relevancia y no por fecha**, y `places.get` no
tiene ningún parámetro para paginar ni para reordenar. De ahí sale el diseño:

- **Se acumula.** Cada sincronización añade las que no estaban y actualiza las que
  repite, emparejando por el identificador de Google. Nunca borra.
- **El histórico empieza el día que se active**, y puede tardar en crecer: si las
  cinco más relevantes no cambian, ese mes no entra ninguna.
- **La media y el total son los de Google**, que cuenta todas las reseñas. No se
  pueden calcular con las pocas que se guardan. Por eso `resumen.totalResenas`
  suele ser mayor que `pagination.totalItems`.
- **Una reseña que sale de esas cinco se queda como estaba**, aunque su autor la
  edite o la borre en Google. Para ocultar una a mano:
  `UPDATE google_resenas SET eliminado_en = NOW() WHERE resena_id = '…'`. La
  sincronización no la hace reaparecer. Entre la caché del servidor y la de los
  navegadores, puede tardar dos horas en dejar de verse.
- **Google puede cambiar el `place_id`** de un negocio, y según su guía contesta
  `NOT_FOUND` al antiguo. Hay que poner el nuevo en `GOOGLE_PLACE_ID`; las reseñas
  anteriores siguen en la tabla, pero dejan de salir en el listado.

### 8.3 Decisiones que no son evidentes

| Decisión | Por qué | Medido |
| --- | --- | --- |
| Se comprueba **cada día** a las 3:00 y se llama a Google si han pasado 30 días | Un cron mensual con «solo si ha pasado más de un mes» se salta meses: la fecha se guarda después del disparo, así que tras un mes de 30 días o menos aún no toca | En 730 días simulados con el planificador real: 14 sincronizaciones y huecos de 61 días con el mensual; 24 y huecos de 31 con el diario |
| También se comprueba **al arrancar**, sin esperar | Si el servidor estaba apagado, se pone al día solo. Ni Google ni la base de datos frenan el arranque | Con la app real: reiniciar no gasta otra llamada, y tras 40 días parada se sincroniza sola |
| La caché está en `ResenasService` y no en un `CacheInterceptor` | El interceptor usa la URL como clave: en una ruta pública, cada `?_t=…` inventado guarda otra copia, y nada limpia las caducadas. Además, así se invalida al sincronizar | Con el interceptor, 3 000 peticiones con `_t` distinto: 3 000 lecturas y 38 MB retenidos. Ahora, una lectura por página y hora, y 50 páginas en memoria como mucho |
| Un solo `INSERT … ON DUPLICATE KEY UPDATE` | Con leer primero y guardar después, dos instancias a la vez insertan la misma reseña y una falla | Leyendo antes, 40 rondas de 40 con `ER_DUP_ENTRY`. Así, en 400 rondas simultáneas no se perdió ni se repitió ninguna; en una, MySQL canceló a una de las dos por interbloqueo y la otra terminó |
| Sin cerrojo entre instancias | El proyecto no tiene ese patrón, y no hace falta: lo peor es una llamada de más. Las demás instancias ven los datos nuevos en una hora como mucho | — |
| Sin índice para el listado | MySQL no lo usa | Con 600 reseñas recorre la tabla igual, en 3 ms |

### 8.4 Lo que le toca al frontend

`GET /resenas` manda todos los datos que hacen falta para cumplir las
[normas de Google](https://developers.google.com/maps/documentation/places/web-service/policies)
al enseñar reseñas. Pintarlos es cosa del frontend.

- **Obligatorio:** la foto del autor y, si cabe, su nombre con el enlace a su
  perfil (`autorFotoUrl`, `autor`, `autorPerfilUrl`); el enlace a la reseña
  (`url`); que vienen de **Google Maps**; y un aviso de cómo se eligen y se
  ordenan. Aquí son una selección que hace Google, de la más nueva a la más
  antigua.
- **Recomendado:** avisar de que el texto es una traducción cuando `traducida` es
  `true` (el original va en `textoOriginal`) y ofrecer el enlace para denunciar
  la reseña (`urlDenuncia`).

Todo puede venir a `null` menos `id`, `calificacion` y `traducida`: hay reseñas
de solo estrellas.

### 8.5 La alternativa que sí cumple los términos

Como dueña del negocio, Viadca puede usar la
[Business Profile API](https://developers.google.com/my-business/content/review-data),
que entrega **todas** sus reseñas y no cinco. Pide autorización con OAuth y sus
[normas](https://developers.google.com/my-business/content/policies) dejan
guardarlas 30 días como mucho, así que cada sincronización tendría que
reemplazarlas en vez de acumularlas. En el código cambian el adaptador de
`ResenasGooglePort` y la sincronización, que hoy nunca borra; el endpoint, no.

### 8.6 Cómo se comprobó

- **88 pruebas nuevas, verificadas con mutación.** De 249 cambios hechos a
  propósito en el código, 243 ponen alguna en rojo, y no hay ninguna prueba que
  no caiga con al menos uno. De los otros seis, cuatro no cambian el resultado y
  dos no tienen prueba: quitar `ResenasModule` de `AppModule` y las entidades de
  `data-source.ts`. Se comprobaron arrancando la aplicación y preguntando a
  TypeORM qué migración generaría.
- **La migración, en MySQL 8.0.46:** `up`, `down` y otra vez `up`. Tras el `down`
  no queda ninguna de las dos tablas; tras el `up` el esquema es idéntico, y las
  otras diez tablas no cambian.
- **La aplicación compilada**, con ese MySQL y un Google simulado: arranca sin
  credenciales, no duplica al volver a sincronizar, reiniciarla no gasta otra
  llamada y tras 40 días parada se pone al día sola. Sin las tablas, solo fallan
  las rutas de reseñas.

**Sin comprobar**, porque no había clave: una llamada a Google que salga bien y
que Google mantenga el identificador de cada reseña de un mes a otro. Si lo
cambiara, se duplicarían. Se ve en la segunda sincronización: en
`Reseñas sincronizadas: N nuevas y M actualizadas`, M debería ser casi siempre
mayor que cero.
