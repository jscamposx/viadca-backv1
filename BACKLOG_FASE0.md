# Fase 0 — Backlog ejecutable (seguridad, configuración y reestructuración de BD)

> **Alcance:** cerrar brechas de seguridad, ordenar la configuración y **reestructurar el esquema de MySQL** dejando migraciones versionadas reales. **No** se refactoriza la arquitectura (eso es Fase 1+). **No** se mide ni se perfila nada: los cambios se justifican por lectura de código, no por benchmarks.
>
> **Decisiones tomadas:**
> 1. El esquema de base de datos **sí se reestructura** (se aceptan renombrados de columnas y cambios de tipo).
> 2. **Los datos de producción se conservan.** Esto es lo que gobierna el bloque E: nada de recrear el esquema desde cero, migraciones de renombrado escritas a mano y ensayo obligatorio contra una copia de producción.
> 3. Los nombres de propiedades TypeScript **no cambian** en esta fase, por lo que **el JSON que consume el frontend no se altera**.
>
> **Orden:** los bloques están ordenados por dependencia. El bloque E (BD) debe ir después del D (config) porque necesita `DataSource` y variables validadas.

---

## Convenciones de este backlog

- `[ ]` = tarea atómica, mergeable por sí sola.
- Cada bloque = **1 PR**. No mezclar bloques en un mismo PR.
- Al final de cada bloque hay un **criterio de cierre** verificable a mano.

---

## Bloque A — Secretos y credenciales (PR 1)

| # | Archivo | Cambio exacto |
|---|---|---|
| A1 | [src/usuarios/usuarios.service.ts:43](src/usuarios/usuarios.service.ts:43) | Eliminar el fallback `|| 'viadca-secret-key-change-in-production'`. Leer `JWT_SECRET` vía `ConfigService` y **fallar en el arranque** si falta (ver D2). |
| A2 | [src/usuarios/usuarios.service.ts:59-90](src/usuarios/usuarios.service.ts:59) | Borrar `createMainAdmin()` y el `implements OnModuleInit` / `onModuleInit()`. El admin pasa a crearse por seed (E7). |
| A3 | [src/usuarios/usuarios.service.ts:84](src/usuarios/usuarios.service.ts:84) | Con A2 desaparece el `logger.log('... admin / admin123456')`. Verificar que no quede ningún log con contraseñas. |
| A4 | `.env.example` | Añadir las variables que el código exige y hoy **no están documentadas**: `JWT_SECRET`, `FRONTEND_URL`, `COOKIE_DOMAIN`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLEANUP_RETENTION_DAYS`, `CLEANUP_HOUR`, `CLEANUP_MINUTE`, `CLEANUP_AUTO_HARD_DELETE`, `CLEANUP_AUTO_IMAGE_CLEANUP`, `CLEANUP_DETAILED_LOGS`, `ADMIN_SEED_USER`, `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD`. |
| A5 | Operación (fuera del repo) | **Rotar `JWT_SECRET` en producción** y **cambiar la contraseña del usuario `admin`** si existe con `admin123456`. Esto invalida las sesiones activas: hacerlo en ventana acordada. |

**Cierre:** arrancar sin `JWT_SECRET` → la app no levanta y dice qué falta. `grep -rn "admin123456" src/` → 0 resultados.

---

## Bloque B — Superficie HTTP (PR 2)

| # | Archivo | Cambio exacto |
|---|---|---|
| B1 | [src/main.ts:53-58](src/main.ts:53) | `origin: true` → función de whitelist sobre `FRONTEND_URL` (admitir lista separada por comas, p. ej. `https://viadca.app,https://www.viadca.app`). Rechazar origen desconocido. Mantener `credentials: true`. |
| B2 | [src/main.ts:40-41](src/main.ts:40) | `json({ limit: '200mb' })` y `urlencoded({ limit: '200mb' })` → **`'2mb'`**. Verificado que es seguro: las imágenes viajan como URL (`contenido` está limitado a 2000 caracteres en [create-imagen.dto.ts:34](src/paquetes/dto/create-imagen.dto.ts:34)), no como base64. |
| B3 | [src/main.ts:11-17](src/main.ts:11) | Quitar los `console.log` del bootstrap que imprimen `FRONTEND_URL`/`PORT`, o reducirlos a un solo log sin valores de entorno. |
| B4 | [src/main.ts:76](src/main.ts:76) | Quitar el `console.error('❌ [GLOBAL VALIDATION] Errores:', JSON.stringify(errors))` del `exceptionFactory`: vuelca el payload del usuario a stdout. |
| B5 | [src/paquetes/paquetes.controller.ts:65-72](src/paquetes/paquetes.controller.ts:65) | Borrar los `console.log('🔐 DEBUG /mis-paquetes - req.user completo:', user)` y similares. **Esto imprime el objeto de usuario autenticado completo.** |
| B6 | [src/utils/debug-body.interceptor.ts](src/utils/debug-body.interceptor.ts) | **Eliminar el archivo** (vuelca bodies completos). Verificar antes que no esté registrado en ningún módulo. |

> **Resuelto después de C1/C2 (ver bloque I).** Esta nota decía que activar `whitelist: true` rompería el panel de admin. Era cierto mientras no existieran DTOs de filtro explícitos; una vez C1/C2 definieron las listas blancas de columnas, se pudo declarar cada filtro en su DTO y activarlo sin perder ninguno.

**Cierre:** petición desde un origen no listado → bloqueada por CORS. `curl` con body de 5 MB → `413`. `grep -rn "console\." src/main.ts src/paquetes/paquetes.controller.ts` → 0.

---

## Bloque C — Filtros dinámicos y SSRF (PR 3)

| # | Archivo | Cambio exacto |
|---|---|---|
| C1 | [src/paquetes/paquetes.service.ts:55-78](src/paquetes/paquetes.service.ts:55) | `mapearCampoFiltro`: sustituir `return mapeo[campo] \|\| \`p.${campo}\`` por lanzar `BadRequestException('Filtro no permitido: ' + campo)`. El mapeo pasa a ser la lista blanca única. |
| C2 | [src/paquetes/paquetes.service.ts:80-91](src/paquetes/paquetes.service.ts:80) | `mapearCampoOrdenamiento`: el fallback silencioso a `p.creadoEn` **oculta errores del cliente**. Cambiar a `BadRequestException` también, o dejar el fallback pero documentarlo explícitamente. |
| C3 | [src/paquetes/paquetes.service.ts:411-430](src/paquetes/paquetes.service.ts:411) | El nombre del placeholder se construye con la clave del usuario (`:${key}`). Aun con C1, sustituirlo por un índice generado (`:f0`, `:f1`, …) para que el nombre del parámetro nunca provenga de la entrada. |
| C4 | [src/mayoristas/mayoristas.service.ts:214-222](src/mayoristas/mayoristas.service.ts:214) | Mismo cambio que C1 (`m.${campo}` → excepción) y mismo cambio de placeholder que C3 en [mayoristas.service.ts:163-182](src/mayoristas/mayoristas.service.ts:163). |
| C5 | [src/paquetes/paquetes.service.ts:1092-1110](src/paquetes/paquetes.service.ts:1092) | Antes del `axios.get(url, { responseType: 'arraybuffer' })`, validar: esquema `https:` obligatorio; host en lista blanca (`maps.googleapis.com`, `lh3.googleusercontent.com`, `*.googleusercontent.com`); resolución DNS que no caiga en `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`; `timeout: 10000`; `maxContentLength: 10 * 1024 * 1024`; `maxRedirects: 0`. |
| C6 | [src/common/validators/security.validator.ts](src/common/validators/security.validator.ts) | Revisar `IsNoSQLInjection`: una regex no protege de SQLi y da falsa sensación de seguridad. Mantenerlo solo como saneo de texto (renombrar su mensaje), la protección real es C1–C4. |

**Cierre:** `GET /paquetes?foo=1` → `400` con "Filtro no permitido: foo". `POST` de imagen con `contenido: http://169.254.169.254/latest/meta-data/` → rechazado sin hacer la petición.

---

## Bloque D — Configuración centralizada y validada (PR 4)

| # | Archivo | Cambio exacto |
|---|---|---|
| D1 | nuevo `src/core/config/` | Crear `app.config.ts`, `database.config.ts`, `auth.config.ts`, `mail.config.ts`, `cloudinary.config.ts` con `registerAs`. Mover ahí el parseo TLS/PEM que hoy vive en [src/app.module.ts:80-180](src/app.module.ts:80). |
| D2 | [src/app.module.ts](src/app.module.ts) | `ConfigModule.forRoot({ isGlobal: true, load: [...], validate })` con esquema **zod**. Obligatorias en `production`: `DB_TYPE`, `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE`, `JWT_SECRET` (mín. 32 chars), `FRONTEND_URL`, `CLOUDINARY_*`, `SMTP_*`. |
| D3 | 8 archivos | Sustituir los accesos directos a `process.env` por `ConfigService` en: [main.ts](src/main.ts), [app.module.ts](src/app.module.ts), [usuarios.service.ts](src/usuarios/usuarios.service.ts), [usuarios.controller.ts](src/usuarios/usuarios.controller.ts), [email.service.ts](src/usuarios/services/email.service.ts), [paquetes-notificacion.service.ts](src/paquetes/paquetes-notificacion.service.ts), [cleanup.config.ts](src/common/config/cleanup.config.ts), [cloudinary.config.ts](src/cloudinary/cloudinary.config.ts). |
| D4 | [src/app.module.ts:205-215](src/app.module.ts:205) | Quitar el `console.log('🔌 DB Config', …)`: imprime host, usuario y base de datos en cada arranque. |
| D5 | [src/common/cleanup.module.ts:13](src/common/cleanup.module.ts:13) y [src/common/queue.module.ts:12](src/common/queue.module.ts:12) | Quitar **ambos** `ScheduleModule.forRoot()` y registrarlo **una sola vez** en `AppModule`. |
| D6 | [src/common/services/cleanup.service.ts:34](src/common/services/cleanup.service.ts:34) | `@Cron('0 2 * * *')` ignora `CLEANUP_HOUR`/`CLEANUP_MINUTE`, que sí se leen en [cleanup.config.ts:26-28](src/common/config/cleanup.config.ts:26). Registrar el cron dinámicamente con `SchedulerRegistry` usando esos valores. |
| D7 | [src/common/services/cleanup.service.ts](src/common/services/cleanup.service.ts) | Añadir guardia `private isRunning = false` con `try/finally` para que dos ejecuciones no se solapen. |

**Cierre:** `grep -rn "process\.env" src/ --include=*.ts` → solo `src/core/config/` y `main.ts` (bootstrap). Con `CLEANUP_HOUR=4` el log de arranque muestra el cron a las 04:00.

---

## Bloque E — Reestructuración de la base de datos (PR 5, el más delicado)

### E1 — Infraestructura de migraciones ✅ HECHO

- [x] `src/database/data-source.ts` con un único export de `DataSource` (la CLI rechaza el archivo si encuentra más de uno) y el mismo parseo de TLS que la app.
- [x] `src/database/migrations/` creada (vacía: aún no hay ninguna migración).
- [x] Scripts en `package.json`: `typeorm`, `migration:generate`, `migration:create`, `migration:run`, `migration:revert`, `migration:show`.
- [x] `autoLoadEntities: true` y lista manual de 9 entidades eliminada de `app.module.ts`. Verificado que las 9 están registradas vía `forFeature`, así que no se pierde ninguna.
- [x] `migrationsRun: false`: las migraciones son un paso explícito del deploy.
- [x] Extra: `src/database/probes/pre-restructure-probe.ts` (`pnpm run db:probe`) implementa los 9 sondeos de E6.2 como script ejecutable, y `src/database/drafts/restructure.draft.ts` es el borrador de E6.4 escrito a mano, **fuera** del glob de migraciones para que `migration:run` no pueda tocarlo.

### E2 — Normalización de nombres de columna a `snake_case`

Las entidades no declaran `name:` en sus `@Column`, así que **la propiedad TS es el nombre real de la columna**. Hoy el esquema mezcla ambos estilos. Se normaliza a `snake_case` en MySQL **manteniendo los nombres de propiedad en TypeScript** (el JSON de la API no cambia).

- [ ] Añadir `SnakeNamingStrategy` (`typeorm-naming-strategies`) en la config de TypeORM. Las columnas con `name:` explícito (las de `SoftDeleteEntity`: `creado_en`, `actualizado_en`, `eliminado_en`) y los `@JoinColumn`/`@JoinTable` ya nombrados **no se ven afectados**.
- [ ] Verificar en el SQL generado que estos renombrados son los únicos que produce:

| Tabla | Antes | Después |
|---|---|---|
| `paquetes` | `codigoUrl` | `codigo_url` |
| `paquetes` | `esPublico` | `es_publico` |
| `paquetes` | `tipoAcceso` | `tipo_acceso` |
| `hoteles` | `placeId` | `place_id` |
| `hoteles` | `isCustom` | `is_custom` |
| `queue_task_history` | `taskId`, `usuarioId`, `usuarioNombre`, `usuarioRol`, `userAgent`, `enqueuedAt`, `startedAt`, `completedAt`, `waitTimeMs`, `executionTimeMs`, `totalTimeMs`, `queueLengthAtEnqueue`, `errorMessage`, `errorStack` | sus equivalentes `snake_case` |

- [ ] **Revisar a mano todo SQL crudo que use esos nombres.** Confirmado que [mayoristas.service.ts:189](src/mayoristas/mayoristas.service.ts:189) ordena por `m.creadoEn` (alias de propiedad, lo traduce TypeORM: OK) y que [paquetes.service.ts:390](src/paquetes/paquetes.service.ts:390) usa `p.eliminado_en IS NULL` en un `where` **crudo** (sigue siendo válido porque esa columna ya era `snake_case`). Hacer `grep -rn "codigoUrl\|esPublico\|tipoAcceso\|placeId\|isCustom" src/ --include=*.ts` y comprobar que ninguna aparición esté dentro de un string SQL.

### E3 — Corrección de tipos mal declarados

- [ ] [src/entities/imagen.entity.ts:17](src/entities/imagen.entity.ts:17): `@Column({ nullable: true }) paquete_id: string` **sin `type`** → TypeORM infiere `varchar(255)` para una FK a un `uuid`. Cambiar a `@Column({ type: 'uuid', nullable: true })`.
- [ ] [src/entities/destino.entity.ts:15](src/entities/destino.entity.ts:15) y [src/entities/itinerario.entity.ts:16](src/entities/itinerario.entity.ts:16): mismo problema (`@Column()` pelado sobre `paquete_id`) → `@Column({ type: 'uuid' })`.
- [ ] [src/entities/queue-task-history.entity.ts:24](src/entities/queue-task-history.entity.ts:24): `usuarioId: number` con `type: 'int'`, pero **`usuarios.id` es `uuid` (string)**. Es un bug de tipo, no solo de estilo: o pasa a `char(36)`, o se elimina la columna. Con datos conservados, la conversión no es en sitio (ver E6.4) y **no recupera los valores**: confirmar primero con el sondeo de E6.2 que no hay nada con significado.
- [ ] [src/entities/queue-task-history.entity.ts:17](src/entities/queue-task-history.entity.ts:17): `taskId: int` referencia un contador en RAM que se reinicia con el proceso; no identifica nada de forma estable. Decidir: convertirlo en `uuid` generado o eliminarlo (ver E8).
- [ ] [src/paquetes/entidades/paquete.entity.ts:91](src/paquetes/entidades/paquete.entity.ts:91): `tipoAcceso` es `@Column({ type: 'varchar', default: 'publico' })` **sin `length`** → `varchar(255)` para un enum de 3 valores. Cambiar a `type: 'enum', enum: ['publico','privado','link-privado']`.
- [ ] [src/paquetes/entidades/paquete.entity.ts:70](src/paquetes/entidades/paquete.entity.ts:70): `moneda` `varchar(3)` tipada como unión `'MXN' | 'USD'` → `type: 'enum'`.
- [ ] [src/entities/imagen.entity.ts:33](src/entities/imagen.entity.ts:33): `contenido` es `mediumtext` pero el DTO lo limita a 2000 caracteres. Reducirlo a `varchar(2048)` **solo si** el sondeo de E6.2 confirma que no hay filas más largas; con datos en producción, un `MODIFY` a un tipo más corto **trunca en silencio** (o falla, según `sql_mode`). Ante la duda, déjalo como está.

### E4 — Nombres de tabla

- [ ] [src/entities/itinerario.entity.ts:11](src/entities/itinerario.entity.ts:11): `@Entity('itinerario')` en singular frente a `paquetes`, `destinos`, `hoteles`, `imagenes`, `usuarios`, `mayoristas`. Renombrar a `itinerarios` en la misma migración.
- [ ] `@Entity('contacto')`: es una tabla de fila única de configuración. Dejarla en singular es defendible; si se renombra, que sea a `configuracion_contacto`, no a `contactos` (no son contactos de clientes).

### E5 — Índices

Añadir en la migración los índices que las consultas actuales necesitan y hoy no existen:

- [ ] `paquetes`: índice compuesto `(eliminado_en, activo, tipo_acceso)` — es el filtro base de [findAllPaginated](src/paquetes/paquetes.service.ts:372) y del listado público.
- [ ] `paquetes`: índice en `favorito` si el panel filtra por él.
- [ ] `mayoristas`: índice en `(eliminado_en, tipo_producto)` — usado por `getMayoristasStats`.
- [ ] `imagenes`: índices en `paquete_id` y `hotel_id` (no hay FK declarada en `hotel_id` que lo cree implícitamente).
- [ ] `usuarios`: ya hay `unique` en `usuario` y `correo`; añadir índice en `token_recuperacion` si se busca por él.

### E6 — Migración con conservación de datos

**Decidido: los datos de producción se conservan.** Esto impone tres reglas que mandan sobre todo lo demás en el bloque E:

> **Regla 1 — TypeORM no detecta renombrados.** `migration:generate` emite `DROP COLUMN codigoUrl` + `ADD COLUMN codigo_url`, lo que **borra los datos de esa columna**. Todos los renombrados de E2 y E4 se escriben **a mano** con `ALTER TABLE … RENAME COLUMN` / `RENAME TABLE`. Nunca aceptes el SQL generado para un renombrado sin leerlo.
>
> **Regla 2 — el renombrado no es compatible hacia atrás.** La app vieja consulta `codigoUrl`; tras la migración esa columna no existe. No hay despliegue progresivo posible: **parar la app → migrar → desplegar la nueva versión**, en ventana de mantenimiento. Con una sola instancia son segundos, pero son segundos de 5xx.
>
> **Regla 3 — una migración que no se ensayó contra una copia real de producción no se ejecuta en producción.**

#### E6.1 — Espejo de producción

- [ ] `mysqldump --single-transaction --routines --triggers <db> > prod_$(date +%F).sql` y guardarlo fuera del repo.
- [ ] Restaurar ese dump en una base local `viadca_mirror`. Todo lo que sigue se ensaya ahí primero.
- [ ] Registrar los recuentos de partida, para comparar al final:
  ```sql
  SELECT 'paquetes', COUNT(*) FROM paquetes
  UNION ALL SELECT 'usuarios', COUNT(*) FROM usuarios
  UNION ALL SELECT 'mayoristas', COUNT(*) FROM mayoristas
  UNION ALL SELECT 'imagenes', COUNT(*) FROM imagenes
  UNION ALL SELECT 'destinos', COUNT(*) FROM destinos
  UNION ALL SELECT 'hoteles', COUNT(*) FROM hoteles
  UNION ALL SELECT 'itinerario', COUNT(*) FROM itinerario
  UNION ALL SELECT 'paquete_mayoristas', COUNT(*) FROM paquete_mayoristas
  UNION ALL SELECT 'paquete_usuarios_autorizados', COUNT(*) FROM paquete_usuarios_autorizados;
  ```
- [ ] Guardar también el esquema de partida: `SHOW CREATE TABLE` de las 9 tablas + las 2 de unión, en un archivo. Es la referencia contra la que se revisa el diff.

#### E6.2 — Sondeos previos (determinan qué puede migrar y qué no)

Ejecutar sobre el espejo **antes** de escribir una línea de migración. Cada resultado cambia una decisión de E3:

- [ ] `SELECT DISTINCT tipoAcceso FROM paquetes;` → si aparece algún valor fuera de `publico|privado|link-privado`, el `ALTER` a `enum` falla. Normalizar esas filas primero.
- [ ] `SELECT DISTINCT moneda FROM paquetes;` → ídem para `MXN|USD`.
- [ ] `SELECT MAX(CHAR_LENGTH(contenido)), COUNT(*) FROM imagenes WHERE CHAR_LENGTH(contenido) > 2048;` → si hay filas largas (base64 histórico), **no** reducir `contenido` a `varchar(2048)` en esta fase; déjalo en `mediumtext` y anótalo como deuda.
- [ ] `SELECT DISTINCT usuarioId FROM queue_task_history;` → confirmar que son `NULL` o basura. Si contuviera algo con significado, no se puede convertir a `uuid` sin mapeo.
- [ ] `SELECT COUNT(*) FROM imagenes WHERE hotel_id IS NOT NULL AND hotel_id NOT IN (SELECT id FROM hoteles);` y la equivalente para `paquete_id` → huérfanos. Si los hay, limpiarlos antes de declarar FKs/índices, o el `ALTER` falla.
- [ ] `SELECT COUNT(*) FROM usuarios WHERE rol = 'admin';` → cuántos admins existen ya (lo necesita E7).

#### E6.3 — Baseline

- [ ] Con las entidades **todavía sin tocar**, ejecutar `pnpm migration:generate --name=Drift` contra el espejo.
  - Si sale vacía: el esquema real coincide con las entidades. Perfecto.
  - Si sale con sentencias: ese es el **drift acumulado** que dejó el `synchronize` antiguo. Revisarlo línea por línea contra el `SHOW CREATE TABLE` de E6.1 y quedártela como `0001-drift.ts`, **descartando cualquier `DROP` que no entiendas al 100%**.
- [ ] Generar `0000-baseline.ts` desde las entidades contra una base **vacía**: contiene los `CREATE TABLE` completos. Sirve para levantar entornos nuevos desde cero.
- [ ] En el espejo y luego en producción, marcar la baseline como ya aplicada **sin ejecutarla**:
  ```sql
  CREATE TABLE IF NOT EXISTS migrations (
    id INT AUTO_INCREMENT PRIMARY KEY,
    timestamp BIGINT NOT NULL,
    name VARCHAR(255) NOT NULL
  ) ENGINE=InnoDB;
  INSERT INTO migrations (timestamp, name) VALUES (<timestamp de la baseline>, '<NombreClase><timestamp>');
  ```
  El `name` debe coincidir **exactamente** con el nombre de la clase exportada por la migración, o TypeORM la volverá a ejecutar.
- [ ] Verificar: `pnpm migration:run` sobre el espejo no intenta recrear nada.

#### E6.4 — Migración de reestructuración (escrita a mano)

Una sola migración `0002-restructure.ts`, en este orden, con su `down()` completo:

- [ ] **Renombrados de columna** (preservan datos):
  ```sql
  ALTER TABLE paquetes RENAME COLUMN codigoUrl TO codigo_url;
  ALTER TABLE paquetes RENAME COLUMN esPublico  TO es_publico;
  ALTER TABLE paquetes RENAME COLUMN tipoAcceso TO tipo_acceso;
  ALTER TABLE hoteles  RENAME COLUMN placeId    TO place_id;
  ALTER TABLE hoteles  RENAME COLUMN isCustom   TO is_custom;
  ```
  Más las 14 de `queue_task_history`, **salvo que E8 decida eliminar la tabla** (en ese caso no se renombra nada ahí).
- [ ] **Renombrado de tabla:** `RENAME TABLE itinerario TO itinerarios;` — comprobar después que las FKs de `itinerarios.paquete_id` siguen vivas (`SHOW CREATE TABLE itinerarios`).
- [ ] **Cambios de tipo de FKs** (E3). Requieren soltar la FK, cambiar el tipo y volver a crearla:
  ```sql
  ALTER TABLE imagenes DROP FOREIGN KEY <nombre_fk>;
  ALTER TABLE imagenes MODIFY COLUMN paquete_id CHAR(36) NULL;
  ALTER TABLE imagenes ADD CONSTRAINT <nombre_fk> FOREIGN KEY (paquete_id) REFERENCES paquetes(id) ON DELETE CASCADE;
  ```
  Igual para `destinos.paquete_id` e `itinerarios.paquete_id`. Los nombres reales de las FKs salen del `SHOW CREATE TABLE` de E6.1 — no los inventes.
- [ ] **Enums** (solo si E6.2 dio valores limpios):
  ```sql
  ALTER TABLE paquetes MODIFY COLUMN tipo_acceso ENUM('publico','privado','link-privado') NOT NULL DEFAULT 'publico';
  ALTER TABLE paquetes MODIFY COLUMN moneda ENUM('MXN','USD') NOT NULL DEFAULT 'MXN';
  ```
- [ ] **`queue_task_history.usuarioId`**: si E6.2 confirmó que no hay datos con significado, `DROP COLUMN` y recrear como `usuario_id CHAR(36) NULL`. No intentes convertir en sitio.
- [ ] **Índices** (E5), al final y con `ALGORITHM=INPLACE, LOCK=NONE` para que no bloqueen:
  ```sql
  ALTER TABLE paquetes ADD INDEX idx_paquetes_listado (eliminado_en, activo, tipo_acceso), ALGORITHM=INPLACE, LOCK=NONE;
  ```
- [ ] Escribir el `down()` invirtiendo **cada** sentencia. Los renombrados se invierten limpiamente; el `DROP COLUMN` de `usuarioId` no recupera datos, y eso debe quedar escrito como comentario en la propia migración.

#### E6.5 — Ensayo

- [ ] Sobre el espejo: `pnpm migration:run` → sin errores.
- [ ] Repetir los recuentos de E6.1: **todos iguales**, salvo los que E6.2 justificó.
- [ ] Verificar que los datos siguen en su sitio, no solo que las columnas existen:
  ```sql
  SELECT COUNT(*) FROM paquetes WHERE codigo_url IS NULL OR codigo_url = '';
  SELECT COUNT(*) FROM hoteles  WHERE place_id   IS NULL OR place_id   = '';
  SELECT tipo_acceso, COUNT(*) FROM paquetes GROUP BY tipo_acceso;
  ```
  Los dos primeros deben dar lo mismo que antes de migrar (normalmente 0); el tercero, la misma distribución que el `SELECT DISTINCT` de E6.2.
- [ ] `pnpm migration:revert` → vuelve al esquema de partida; comparar con el `SHOW CREATE TABLE` guardado.
- [ ] Volver a aplicar y **arrancar la app contra el espejo**, recorriendo el checklist del bloque H completo. Las entidades ya tienen `SnakeNamingStrategy`: si algún SQL crudo quedó sin revisar (E2), aquí es donde explota.

#### E6.6 — Ejecución en producción

- [ ] Ventana de mantenimiento anunciada. Backup fresco inmediatamente antes (`mysqldump`), verificado que se restaura.
- [ ] Parar la app.
- [ ] `pnpm migration:run`.
- [ ] Desplegar la nueva versión y arrancar.
- [ ] Humo mínimo en caliente: login, `GET /paquetes/listado`, un paquete privado, una exportación.
- [ ] **Plan de vuelta atrás:** redesplegar la versión anterior + `pnpm migration:revert`. Si el revert falla, restaurar el backup. Tener decidido de antemano el umbral de tiempo para pasar de "lo arreglo" a "restauro el backup".

### E7 — Seed explícito

- [ ] Crear `src/database/seeds/admin.seed.ts` que lea `ADMIN_SEED_USER`, `ADMIN_SEED_EMAIL` y `ADMIN_SEED_PASSWORD` del entorno y falle si falta alguna (nada de contraseñas por defecto en el código).
- [ ] Añadir `"seed:admin": "ts-node src/database/seeds/admin.seed.ts"`.
- [ ] Reemplaza lo que A2 eliminó de `onModuleInit`.
- [ ] **Con datos conservados ya existe un admin** (E6.2 dice cuántos). El seed debe ser idempotente y **no** tocar al admin existente: si ya hay un usuario con rol `admin`, que registre un aviso y termine con éxito sin escribir nada. Nunca debe resetear una contraseña en uso — el cambio de credenciales del admin actual es A5, una acción manual y consciente.

### E8 — `queue_task_history` (decisión previa)

- [ ] Decidir **antes** de migrar esta tabla: si el `QueueInterceptor` global se va a retirar (Fase 4 de la propuesta de arquitectura), esta tabla y sus 14 columnas de auditoría se vuelven código muerto. Si la decisión es retirarlo, **no inviertas la migración de E2/E3 en ella: elimínala**.

**Cierre del bloque E:** sobre el espejo de producción, `migration:run` deja todos los recuentos de E6.1 intactos y `codigo_url`/`place_id` sin valores vacíos; `migration:revert` devuelve el esquema de partida; `SHOW CREATE TABLE paquetes` no tiene ninguna columna en camelCase; el checklist del bloque H pasa entero contra el espejo migrado; y el frontend sigue recibiendo `codigoUrl`/`tipoAcceso` igual que antes. En un entorno nuevo y vacío, `migration:run` + `seed:admin` levantan el sistema desde cero.

---

## Bloque F — Caché (PR 6)

| # | Archivo | Cambio exacto |
|---|---|---|
| F1 | 5 módulos | Eliminar los `CacheModule.register` locales de [paquetes.module.ts:37](src/paquetes/paquetes.module.ts:37), [usuarios.module.ts:16](src/usuarios/usuarios.module.ts:16), [mayoristas.module.ts:14](src/mayoristas/mayoristas.module.ts:14), [contacto.module.ts:12](src/contacto/contacto.module.ts:12) y [admin.module.ts:11](src/admin/admin.module.ts:11). Dejar **solo** el global de [app.module.ts:42](src/app.module.ts:42). |
| F2 | [src/app.module.ts:44](src/app.module.ts:44) | `ttl: 300` en `@nestjs/cache-manager` v3 son **300 ms**, no 5 minutos. Escribirlo explícito: `ttl: 5 * 60 * 1000`. Igual con `@CacheTTL(300)` en [paquetes.controller.ts:48](src/paquetes/paquetes.controller.ts:48). |
| F3 | [src/app.module.ts:42](src/app.module.ts:42) | **Verificar que `max` siga siendo una opción válida.** En `cache-manager` v6/v7 (Keyv) el límite de entradas se configura en el store (`lruSize` de `CacheableMemory`), no como `max` en `register()`. Si es así, los `max: 200/500/1000` actuales son no-ops y hay que configurar el store. |
| F4 | — | **Ojo:** F2 cambia comportamiento observable. Hoy la caché expira en 0,3 s, es decir, prácticamente no cachea. Al pasar a 5 minutos empiezan a servirse datos rancios. Antes de subir el TTL, revisar la invalidación: cada `create`/`update`/`delete` de paquetes y mayoristas debe limpiar las claves del listado. Si no hay tiempo para eso, subir el TTL solo en los endpoints públicos de lectura y dejar los de admin en segundos. |

**Cierre:** un `GET /paquetes/listado` repetido dentro del TTL no golpea MySQL (visible con `DB_LOGGING=true`), y tras un `PATCH` de paquete el listado refleja el cambio de inmediato.

---

## Bloque G — Higiene de proyecto (PR 7)

| # | Archivo | Cambio exacto |
|---|---|---|
| G1 | [package.json:93-105](package.json:93) | Jest tiene `rootDir: "src"` y `testRegex: ".*\\.spec\\.ts$"`, por lo que `pnpm test` **no descubre** `test/cleanup.service.spec.ts`. Cambiar a `rootDir: "."` con `roots: ["<rootDir>/src", "<rootDir>/test"]`, o mover el test a `src/`. |
| G2 | [package.json:22-65](package.json:22) | Mover a `devDependencies`: `@nestjs/cli`, `@nestjs/schematics`, `@swc/cli`, `@swc/core`, `typescript`, `@types/bcrypt`, `@types/jsonwebtoken`, `@types/multer`, `@types/nodemailer`, `@types/pdfkit`. |
| G3 | `package.json` | Eliminar `xlsx` (se usa `exceljs`), `nestjs-prometheus` y `crypto`: verificado que no tienen ni un solo import en `src/`. El único uso aparente de `crypto` es `import * as crypto from 'crypto'` en [usuarios.service.ts:14](src/usuarios/usuarios.service.ts:14), que resuelve al módulo nativo de Node, **no** al paquete npm; cambiarlo a `node:crypto` para que quede explícito. |
| G4 | [src/usuarios/middleware/optional-auth.middleware.ts](src/usuarios/middleware/optional-auth.middleware.ts) | **Eliminar.** No lo importa nadie; el que se usa es [optional-auth.guard.ts](src/usuarios/guards/optional-auth.guard.ts). |
| G5 | `src/assets/imagenes/COTIZACIÓN EJEMPLO (1).pdf` | Sacar de `src/assets/` a `docs/samples/sample-quote.pdf` (o borrar). `nest-cli.json` lo está empaquetando dentro de `dist/`. |
| G6 | [src/paquetes/paquetes.module.ts:6-9](src/paquetes/paquetes.module.ts:6) | Cosmético: `../paquetes/paquetes.controller` → `./paquetes.controller`. |
| G7 | `README.md` | Corregir las afirmaciones que ya no coinciden con el código tras los bloques B y E: CORS, `whitelist`, límite de payload y migraciones. Documentar `DB_TYPE`, que el código exige y el README no menciona. |

**Cierre:** `pnpm test` ejecuta `cleanup.service.spec.ts`. `pnpm install --prod` no instala el compilador de TypeScript. `dist/assets/` solo contiene `logo.png`.

---

## Bloque H — Verificación manual de cierre de fase

No hay suite de regresión, así que este checklist se ejecuta a mano contra preproducción después de cada bloque, y completo al final:

- [ ] Registro de usuario + verificación de correo.
- [ ] Login / logout / refresh de cookie (con el nuevo `JWT_SECRET`).
- [ ] Recuperación de contraseña de punta a punta.
- [ ] `GET /paquetes/listado` público (paginado y con `search`).
- [ ] Listado de admin **con filtros** (`activo`, `tipoAcceso`, `mayorista`) y con un filtro inválido → `400`.
- [ ] Acceso a paquete privado: autorizado ✅ / no autorizado ❌ / por link privado ✅.
- [ ] `GET /mis-paquetes` como usuario normal.
- [ ] Crear paquete con hotel, destinos, itinerario e imágenes (incluida una `google_places_url` legítima).
- [ ] Actualizar y borrar paquete (soft delete), y comprobar que el listado lo excluye.
- [ ] Exportación a Excel y a PDF.
- [ ] CRUD de mayoristas y de contacto.
- [ ] Ejecución manual del cleanup desde el panel de admin.

---

## Fuera de alcance de la Fase 0 (y por qué)

| Tema | Por qué no va aquí |
|---|---|
| Retirar el `QueueInterceptor` global | Es una decisión de arquitectura con efecto colateral en `queue_task_history` (E8) y quita un freno de sobrecarga. Hazlo como decisión consciente, no como "quick win". |
| Reemplazar los 70 `console.*` por Pino | Los peligrosos (los que vuelcan usuario, payload y config) se eliminan en B3–B6 y D4. El resto es trabajo de la fase de observabilidad. |
| Renombrar propiedades/clases a inglés | Cambia el contrato JSON con el frontend. Requiere `/api/v1` y coordinación; es Fase 3. |
| Partir `paquetes.service.ts` y el template de Excel | Es la refactorización en sí, no la estabilización. |
| `strict: true` en TypeScript | Va con la refactorización: activarlo hoy enciende cientos de errores en archivos que se van a reescribir igualmente. |

---

## Bloque I — `whitelist` en el `ValidationPipe` ✅ HECHO

Estaba fuera de alcance por depender de C1/C2. Con esos hechos, se desbloqueó.

- [x] Auditados los 19 DTOs: 165 propiedades, 21 sin decorador de validación y **todas en DTOs de respuesta**, que no pasan por el pipe. Ningún DTO de entrada pierde campos al activar `whitelist`.
- [x] `PaginationDto` reducido a los parámetros de control y **eliminado `[key: string]: any`**, que era lo que dejaba pasar cualquier clave.
- [x] `PaquetesQueryDto` con los 13 filtros de `PaquetesService.FILTROS_PERMITIDOS`, y `MayoristasQueryDto` con los 3 de mayoristas. Los listados de usuarios siguen con la base, que es lo único que usan.
- [x] `whitelist: true` en `main.ts`. `forbidNonWhitelisted` se queda en `false`: ponerlo en `true` haría fallar cualquier petición con un parámetro de más, y eso sí rompería al frontend.
- [x] `page` y `limit` validados como enteros ≥ 1. Antes `limit=abc` llegaba como `NaN` a `.take()`.
- [x] 28 pruebas nuevas con el `ValidationPipe` configurado igual que en `main.ts`.

**Lo que confirmaron las pruebas, en vez de darlo por supuesto:** `@IsOptional()` por sí solo basta para que `whitelist` no descarte la propiedad. De eso dependían `activo`, `favorito`, `personas`, `precio_total` y `descuento`, que no tienen más decoradores. Si no hubiera bastado, el panel habría seguido devolviendo `200` con datos sin filtrar.

**Decisión documentada sobre `pais`:** se declara en el DTO aunque el servicio no lo soporte, para que llegue y reciba un `400` explícito. Si no se declarara, el pipe lo descartaría y la respuesta saldría sin filtrar con el cliente creyendo que se aplicó — un fallo silencioso es peor que un error.

### Queda pendiente (decisión, no trabajo)

Acotar los listados grandes: hoy `limit` no tiene tope y `noPagination=true` devuelve la tabla entera. Poner tope solo a `limit` no protegería de nada mientras `noPagination` siga abierto, así que son una sola decisión.

---

## Decisiones pendientes del bloque E — resueltas (18 dic 2026)

| Decisión | Resolución |
| --- | --- |
| **E8** — ¿sobrevive `queue_task_history`? | **No.** La migración la elimina. Consecuencia: retirar el `QueueInterceptor` global pasa a ser **requisito previo** de la migración, no trabajo posterior de la Fase 5. |
| **E4** — ¿se renombra `contacto`? | **Sí**, a `configuracion_contacto`. Guarda una sola fila de configuración, no mensajes. |
| **E6.1** — espejo de producción | **Aplazado.** La Fase 1 no se ejecuta por ahora; queda todo preparado. |
