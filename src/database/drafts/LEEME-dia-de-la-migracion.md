# Día de la migración — qué hay aquí y en qué orden se usa

Esta carpeta contiene lo que **todavía no está activo** porque solo puede
activarse a la vez que la migración de la base de datos.

| Archivo | Qué es |
|---|---|
| `entities-snake-case.patch` | Los cambios de código que acompañan a la migración. **Verificado**: typecheck en 0, build correcto y 44 tests pasando con el parche aplicado. |
| `restructure.draft.ts` | Borrador de la migración, escrito a mano. Hay que completarlo con la salida de `pnpm run db:probe`. |

## Por qué el parche no está aplicado

El parche activa `SnakeNamingStrategy`, así que la app pasa a consultar
`codigo_url`, `es_publico`, `tipo_acceso`, `place_id` e `is_custom`. La base de
datos actual todavía tiene esas columnas en camelCase.

**Aplicar el parche sin haber corrido la migración rompe la aplicación entera**:
cada consulta a `paquetes` y `hoteles` falla. Y al revés: correr la migración
sin el parche la rompe igual. Van juntos, y por eso no hay despliegue progresivo
posible (ver E6.6 del backlog).

## Qué contiene el parche

**1. `SnakeNamingStrategy`** en los dos puntos de configuración —
`app.module.ts` y `data-source.ts`. Tienen que coincidir exactamente: si
difieren, las migraciones que genere la CLI no se corresponden con lo que
consulta la app. Las columnas con `name:` explícito (`creado_en`,
`actualizado_en`, `eliminado_en`) y los `@JoinColumn`/`@JoinTable` ya nombrados
no se ven afectados.

**2. Tipos de columna mal declarados:**

- `imagenes.paquete_id`, `destinos.paquete_id`, `itinerario.paquete_id`:
  `@Column()` sin `type` sobre claves foráneas que apuntan a un `uuid`, así que
  TypeORM las creó como `varchar(255)`. Pasan a `uuid`.
- `paquetes.tipoAcceso`: era `varchar` sin `length`, es decir `varchar(255)`
  para tres valores posibles. Pasa a `enum`.
- `paquetes.moneda`: `varchar(3)` → `enum('MXN','USD')`.

**3. `queue_task_history.usuarioId`: `int` → `char(36)`.**

Esto apareció al aplicar el parche, y es más grave de lo que parecía en el
backlog. El typecheck reveló que la columna **sí se escribe desde el código**:

```
queue.interceptor.ts:33   userId: request.user?.id || request.user?.usuario || null
request-queue.service.ts  usuarioId: task.metadata?.userId     // tipado number
queue-task-history.entity usuarioId: number                     // columna int
```

`request.user.id` es un **uuid**. Lleva desde siempre metiéndose un uuid en una
columna `int`, así que lo que hay almacenado no sirve para nada. El parche
corrige la cadena completa: `TaskMetadata.userId`, las firmas de
`getTaskHistory` y `getTaskStats`, y los dos DTOs de filtrado.

> Consecuencia: el filtro `usuarioId` del panel de administración de la cola
> nunca funcionó. Después del parche aceptará uuids, pero **los datos
> históricos no se recuperan**: la migración descarta esa columna y la recrea.
> Si el bloque E8 decide retirar el `QueueInterceptor`, esta tabla sobra entera
> y todo este punto desaparece.

## Orden de ejecución

1. Restaurar el dump de producción en un espejo local (E6.1).
2. `pnpm run db:probe` contra el espejo.
3. Completar `restructure.draft.ts` con los nombres reales de las claves
   foráneas y resolver los tres bloques CONDICIONAL.
4. Moverlo a `src/database/migrations/<timestamp>-Restructure.ts`.
5. Generar y marcar la baseline (E6.3).
6. **Aplicar el parche:** `git apply src/database/drafts/entities-snake-case.patch`
7. Ensayar contra el espejo: `migration:run`, recuentos, `migration:revert`,
   `migration:run`, y el checklist completo del bloque H.
8. Producción (E6.6): backup → parar la app → `migration:run` → desplegar.

## Si el parche ya no aplica

Se generó contra el estado del árbol al terminar los bloques A–G y E1. Si esos
archivos cambian antes del día de la migración, `git apply` fallará. En ese caso
no hay que forzarlo: los cambios están descritos arriba uno por uno y son nueve
archivos, se rehacen a mano en un rato.
