# Plan: buscador por rango de fechas (hora Colombia) + manual de uso

Estado: aprobado. Implementa `build`, verifica `tester`.

## Decisiones
- **`created_at` se guarda en hora de Colombia** (`America/Bogota`, UTC-5 fijo, sin horario de verano). Se escribe explícitamente en el `INSERT` con `datetime('now', '-5 hours')`, y el esquema nuevo usa ese mismo `DEFAULT`. Formato existente `'YYYY-MM-DD HH:MM:SS'`.
- **Filtro por rango, no por día único**: `GET /api/logs?from=YYYY-MM-DD&to=YYYY-MM-DD`. Día único = `from=to=D`. Se elimina el parámetro `date` propuesto antes (no llegó a implementarse, no hay compatibilidad que romper).
- Un solo extremo permitido: `from` → sin límite superior; `to` → sin límite inferior. Ninguno → 400. `from > to` → 400.
- Envelope de respuesta igual: `{ count, data }`.

## Contrato (nuevo endpoint)
`GET /api/logs?from=2026-12-01&to=2026-12-13` + header `x-api-key`.

- 200 → `{ "count": 2, "data": [ { "id", "userid", "service", "type", "send", "body", "created_at" } ] }`, orden `created_at, id` ascendente.
- Rango sin filas → 200 `{ "count": 0, "data": [] }`.
- 400 `VALIDATION_ERROR` con `details` por campo: formato inválido, fecha imposible (`2026-02-30`), `from > to`, parámetro duplicado (`?from=a&from=b`), o ninguno presente.
- 401 sin clave (middleware existente).

## Implementación
- `src/db.ts`:
  - `INSERT` explícito de `created_at` con `datetime('now', '-5 hours')`.
  - `SCHEMA`: `DEFAULT (datetime('now', '-5 hours'))` para BD nuevas (no altera tablas existentes; el insert explícito cubre esos casos).
  - `listRange(from: string | null, to: string | null): LogRow[]` con 3 sentencias preparadas (`from+to`, solo `from`, solo `to`) y límites exclusivos: `[from 00:00:00, (to+1 día) 00:00:00)`. Comparación textual → **usa `idx_logs_created_at`**.
- `src/validation.ts`: `validateDateRangeQuery(query)` → exige string único, regex `^\d{4}-\d{2}-\d{2}$`, fecha real (round-trip `Date.UTC`), `from <= to`; devuelve `{ from, to }` con nulls donde falte.
- `src/routes/logs.ts`: añadir `router.get("/")` → validar → `db.listRange` → 200 `{ count, data }`.
- `docs/manual-de-uso.md`: requisitos, instalación (nota `pnpm-workspace.yaml`/`allowBuilds`), variables de entorno, ejecución, **POST** y **GET con rango** (ejemplos curl/PowerShell), **zona horaria Bogotá (UTC-5)** documentada, códigos de error, operación SQLite (WAL, backup, retención), seguridad y solución de problemas.

## Ficheros afectados
`src/db.ts`, `src/validation.ts`, `src/routes/logs.ts`, `docs/manual-de-uso.md` (nuevo). Tras aprobación: `docs/roadmap/plans/api-logs-search-range.md` + línea en `docs/roadmap.md`.

## Criterios de aceptación
1. Tras un POST, `created_at` es hora de Bogotá (≈ UTC-5), verificable comparando con UTC del servidor.
2. `from`+`to` → solo filas dentro del rango inclusivo, orden correcto.
3. `from=to=D` → solo ese día.
4. Solo `from` → sin límite superior; solo `to` → sin límite inferior.
5. Ningún parámetro, formato inválido, fecha imposible, `from > to` o duplicados → 400 con detalle por campo.
6. Rango vacío → 200 con array vacío; sin clave → 401.
7. POST existente sin regresiones (201/400/401).
8. `pnpm exec tsc --noEmit` sin errores.
9. Manual con ejemplos ejecutables que devuelven lo documentado.

## Riesgos
- **Cambio de semántica de `created_at`** (UTC → Bogotá): consumidores previos verán -5 h. No hay BD en el repo; si existiera una con datos UTC, sus filas quedarían desplazadas (documentado: recrear o migrar `UPDATE ... datetime(created_at,'-5 hours')`).
- **Sin paginación** (requisito "todos"): rangos amplios pueden devolver respuestas grandes; paginación fuera de alcance.
- Depende del reloj del servidor; `datetime('now')` es UTC interno, así que el offset -5 es estable ante cambios de TZ del host.
- Supuesto: Colombia sin DST (correcto desde 1993).

## Fuera de alcance
Filtros por `userid`/`service`/`type`, paginación, orden configurable, fechas con hora, zona horaria por parámetro, export CSV, retención automática.
