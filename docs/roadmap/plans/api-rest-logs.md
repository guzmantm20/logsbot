# Plan: API REST de ingesta de logs (Express + TypeScript + better-sqlite3)

Estado: aprobado. Implementa `build`, verifica `tester`.

## Supuestos
- **"bettersql" = `better-sqlite3`**.
- **`send(request, response)`** = enum de dirección: `send: "request" | "response"`.
- **`body` es un string** (texto libre o JSON serializado por el cliente), no se parsea ni valida como JSON.
- Campos del payload: `userid`, `service`, `type`, `send`, `body`.
- Alcance v1: solo ingesta (POST /api/logs).

## Seguridad
- **API key obligatoria** en todas las rutas de `/api/*` mediante header `x-api-key`.
- Clave leída de `API_KEY` (env). Si falta al arrancar, **el proceso no levanta** (fallo rápido, sin default inseguro).
- Comparación con `crypto.timingSafeEqual` (con comprobación previa de longitud). Sin dependencias nuevas.
- Respuestas: sin clave o clave inválida → `401 UNAUTHORIZED` con el mismo envelope de error (sin filtrar detalles).
- La clave nunca se escribe en logs ni en la BD. `.env` en `.gitignore`; `.env.example` incluye `API_KEY=` vacío.

## Contrato de API
`POST /api/logs` → headers: `x-api-key`, `Content-Type: application/json`

```json
{ "userid": "u-123", "service": "billing", "type": "consult", "send": "request", "body": "{\"orderId\":42}" }
```

- 201 → `{ "id": 42 }`
- 401 `UNAUTHORIZED` (clave ausente/incorrecta)
- 400 `VALIDATION_ERROR` → `{ "error": { "code", "message", "details": [{ "field", "message" }] } }`
- 400 `INVALID_JSON` (JSON malformado del envelope), 413 (payload > 1 MB), 404 JSON, 500 `INTERNAL_ERROR`.

Validación manual (sin zod): `userid` string no vacío; `service` string no vacío; `type ∈ {consult, sell}`; `send ∈ {request, response}`; **`body` string** (se acepta cadena vacía; objeto/número/null → 400). Campos desconocidos ignorados.

## Modelo de datos (SQLite, WAL)
```sql
CREATE TABLE IF NOT EXISTS logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  userid TEXT NOT NULL,
  service TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('consult','sell')),
  send TEXT NOT NULL CHECK (send IN ('request','response')),
  body TEXT NOT NULL DEFAULT '',   -- string tal cual lo envía el cliente
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_logs_userid ON logs(userid);
CREATE INDEX idx_logs_service_type ON logs(service, type);
CREATE INDEX idx_logs_created_at ON logs(created_at);
```
Sentencias preparadas (parametrizadas) → sin inyección SQL.

## Estructura
```
logsbot/
├─ package.json, tsconfig.json, .gitignore, .env.example
├─ src/
│  ├─ index.ts          # bootstrap + graceful shutdown (cierra DB)
│  ├─ app.ts            # app Express 5, middlewares, rutas
│  ├─ config.ts         # PORT, HOST, DB_PATH, BODY_LIMIT, API_KEY (obligatoria)
│  ├─ db.ts             # apertura, pragmas, schema, prepared statements
│  ├─ types.ts          # LogInput, LogType, SendDirection
│  ├─ validation.ts     # validación manual del payload
│  ├─ errors.ts         # AppError + middleware de errores
│  ├─ auth.ts           # requireApiKey (x-api-key, timing-safe)
│  └─ routes/logs.ts    # POST /api/logs
└─ data/                # logs.db, -wal, -shm (gitignored)
```

## Dependencias (requieren aprobación antes de instalar)
- Producción: `express@^5`, `better-sqlite3@^12`
- Desarrollo: `typescript@^5`, `tsx`, `@types/node`, `@types/express`, `@types/better-sqlite3`
- Scripts: `dev` (tsx watch), `build` (tsc), `start` (node dist/index.js). Sin `dotenv`.

## Pasos de implementación
1. `package.json` + `tsconfig.json` (ESM/NodeNext, strict; imports con `.js`).
2. `.gitignore` y `.env.example`.
3. `config.ts` (exige `API_KEY`), `types.ts`, `db.ts`.
4. `validation.ts`, `errors.ts`, `auth.ts`.
5. `routes/logs.ts`, `app.ts`, `index.ts`.
6. Handoff a `tester` (build no ejecuta nada).

## Criterios de aceptación
1. POST válido con `x-api-key` correcta → 201 con `id`; fila persistida (incluido `body` como string exacto).
2. Sin `x-api-key` o clave inválida → 401.
3. Falta/vacío `userid` o `service` → 400. 4. `type` inválido → 400. 5. `send` inválido → 400.
6. `body` no string (objeto/número/null) → 400; string (incl. vacío) aceptado.
7. JSON malformado → 400 `INVALID_JSON`; ruta desconocida → 404 JSON; payload > 1 MB → 413.
8. Arranque sin `API_KEY` → error de configuración, no escucha.
9. `pnpm build` sin errores de TS; `pnpm start` sirve; datos persisten tras reinicio.

## Riesgos
- **better-sqlite3 en Node 26**: addon nativo; si no hay prebuild del ABI pedirá toolchain (VS Build Tools + Python). Fallback: `node:sqlite` (`DatabaseSync`, stdlib).
- **Clave única compartida**: sin rotación ni rate limiting; clientes con la clave pueden leerla si no se protege en su lado. Recomendado: rotación y límites en v2.
- `body` en texto plano puede contener PII/tokens: definir política de redacción más adelante.
- Crecimiento ilimitado de la tabla; retención fuera de alcance. Bind por defecto en `127.0.0.1`.

## Fuera de alcance
GET/filtros/paginación, rate limiting, rotación de claves, retención, Docker, migraciones, CI, tests automatizados (los define `tester`).
