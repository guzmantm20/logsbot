# Manual de uso — API REST de logs

Servicio de ingesta y consulta de logs de peticiones construido con **Express + TypeScript + better-sqlite3**.

> Para publicar el servicio en un VPS con Docker, sigue [manual-despliegue-docker.md](manual-despliegue-docker.md).

## 1. Requisitos

- Node.js **>= 20** (probado con Node 26)
- **pnpm** (probado con pnpm 12)

## 2. Instalación

```powershell
pnpm install
```

Si el comando falla con `ERR_PNPM_IGNORED_BUILDS`, pnpm 12 necesita aprobación explícita para los scripts de compilación nativos (`better-sqlite3` compila el binario de SQLite; `esbuild` es necesario por `tsx`). Debe existir `pnpm-workspace.yaml` en la raíz:

```yaml
allowBuilds:
  better-sqlite3: true
  esbuild: true
```

Tras crearlo, vuelve a ejecutar `pnpm install`.

## 3. Configuración

Variables de entorno:

| Variable | Obligatoria | Por defecto | Descripción |
|---|---|---|---|
| `API_KEY` | **Sí** | — | Clave de acceso. Sin ella el servidor **no arranca**. |
| `PORT` | No | `3000` | Puerto TCP (1–65535). |
| `HOST` | No | `127.0.0.1` | Interfaz de escucha. |
| `DB_PATH` | No | `./data/logs.db` | Ruta del archivo SQLite. |
| `BODY_LIMIT` | No | `1mb` | Límite del cuerpo de la petición. |

El archivo `.env.example` sirve como plantilla. Los scripts npm **no** leen `.env` automáticamente; define las variables en la sesión:

```powershell
# PowerShell
$env:API_KEY = 'mi-clave-secreta'
$env:PORT = '3000'
```

Alternativa con Node 26: copiar `.env.example` a `.env` y ejecutar `node --env-file=.env dist/index.js`.

## 4. Ejecución

| Comando | Qué hace |
|---|---|
| `pnpm dev` | Desarrollo con recarga en caliente (`tsx watch`). |
| `pnpm build` | Compila TypeScript a `dist/`. |
| `pnpm start` | Ejecuta `dist/index.js` (requiere `pnpm build` previo). |

Ejemplo completo:

```powershell
$env:API_KEY = 'mi-clave-secreta'
pnpm dev
# Servidor escuchando en http://127.0.0.1:3000
```

## 5. Estructura del proyecto

```
logsbot/
├─ package.json, tsconfig.json, .gitignore, .env.example, pnpm-workspace.yaml
├─ src/
│  ├─ index.ts          # bootstrap + graceful shutdown (cierra DB)
│  ├─ app.ts            # Express 5: auth → json → rutas → 404 → errores
│  ├─ config.ts         # variables de entorno (exige API_KEY)
│  ├─ db.ts             # better-sqlite3, WAL, schema, sentencias preparadas
│  ├─ types.ts          # LogInput, LogRow, enums
│  ├─ validation.ts     # validación manual del payload y del rango de fechas
│  ├─ errors.ts         # AppError
│  ├─ auth.ts           # requireApiKey (x-api-key, timing-safe)
│  └─ routes/logs.ts    # POST y GET /api/logs
├─ docs/                # roadmap y manual
└─ data/                # logs.db (+ -wal, -shm), generado en runtime
```

## 6. API

URL base: `http://127.0.0.1:3000`. Todas las rutas bajo `/api/*` requieren el header:

```
x-api-key: <tu clave>
```

### 6.1 POST /api/logs — registrar un log

Cuerpo JSON con estos campos:

| Campo | Tipo | Obligatorio | Valores |
|---|---|---|---|
| `userid` | string | Sí | No vacío |
| `service` | string | Sí | No vacío |
| `type` | string | Sí | `consult` \| `sell` |
| `send` | string | Sí | `request` \| `response` |
| `body` | string | Sí | Cualquier string (no se parsea como JSON) |

curl:

```bash
curl -X POST http://127.0.0.1:3000/api/logs \
  -H "Content-Type: application/json" \
  -H "x-api-key: mi-clave-secreta" \
  -d '{"userid":"u-123","service":"billing","type":"consult","send":"request","body":"{\"orderId\":42}"}'
```

PowerShell:

```powershell
Invoke-RestMethod -Uri 'http://127.0.0.1:3000/api/logs' -Method Post `
  -Headers @{ 'x-api-key' = 'mi-clave-secreta' } `
  -ContentType 'application/json' `
  -Body '{"userid":"u-123","service":"billing","type":"consult","send":"request","body":"{\"orderId\":42}"}'
```

Respuesta `201 Created`:

```json
{ "id": 1 }
```

### 6.2 GET /api/logs — buscar por rango de fechas

Parámetros de query:

| Parámetro | Tipo | Obligatorio | Descripción |
|---|---|---|---|
| `from` | `YYYY-MM-DD` | Al menos uno de `from`/`to` | Fecha inicial **inclusiva**. Sin límite superior si `to` no se envía. |
| `to` | `YYYY-MM-DD` | Al menos uno de `from`/`to` | Fecha final **inclusiva**. Sin límite inferior si `from` no se envía. |

**Zona horaria: días calendario de Bogotá (`America/Bogota`, UTC-5).** Un solo día = `from=to=D`.

curl:

```bash
curl "http://127.0.0.1:3000/api/logs?from=2026-12-01&to=2026-12-13" \
  -H "x-api-key: mi-clave-secreta"
```

Respuesta `200 OK`:

```json
{
  "count": 1,
  "data": [
    {
      "id": 1,
      "userid": "u-123",
      "service": "billing",
      "type": "consult",
      "send": "request",
      "body": "{\"orderId\":42}",
      "created_at": "2026-12-12 21:25:48"
    }
  ]
}
```

- Orden: `created_at` ascendente, luego `id` ascendente.
- Rango sin registros: `{"count":0,"data":[]}`.

### 6.3 Códigos de error

Formato estándar de error:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Payload inválido",
    "details": [{ "field": "type", "message": "debe ser uno de: consult, sell" }]
  }
}
```

| Código HTTP | `code` | Cuándo |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Payload inválido o parámetros de fecha inválidos (`details` indica el campo). |
| 400 | `INVALID_JSON` | Cuerpo JSON malformado. |
| 401 | `UNAUTHORIZED` | Falta o es incorrecta la clave `x-api-key`. |
| 404 | `NOT_FOUND` | Ruta no existente. |
| 413 | `PAYLOAD_TOO_LARGE` | Cuerpo mayor que `BODY_LIMIT`. |
| 500 | `INTERNAL_ERROR` | Error interno (ver log del servidor). |

## 7. Zona horaria

- `created_at` se guarda en **hora de Colombia** (`America/Bogota`, UTC-5, sin horario de verano): el valor escrito es `datetime('now', '-5 hours')` de SQLite.
- Los parámetros `from`/`to` son días calendario de Bogotá.
- Si migras una base de datos con datos previos en UTC:

  ```sql
  UPDATE logs SET created_at = datetime(created_at, '-5 hours');
  ```

## 8. Operación (SQLite)

- Archivo en `DB_PATH` (por defecto `./data/logs.db`) con **WAL** activo. Se generan también `logs.db-wal` y `logs.db-shm`.
- Concurrencia: un proceso de escritura; los clientes concurrentes se serializan de forma segura.
- **Backup**: para el servicio y copia `data/logs.db*`, o sin pararlo con `sqlite3 data/logs.db ".backup data/backup.db"`.
- **Retención**: no hay limpieza automática; borrar o archivar filas manualmente, por ejemplo:

  ```sql
  DELETE FROM logs WHERE created_at < '2026-01-01 00:00:00';
  ```

## 9. Seguridad

- API key obligatoria (`x-api-key`) en todas las rutas; comparación timing-safe. La clave no se registra en logs ni se guarda en la BD.
- Por defecto escucha solo en `127.0.0.1`; para exponerlo públicamente, usar un reverse proxy con TLS y cambiar `HOST` deliberadamente.
- **Sin rate limiting** ni rotación automática de claves (pendiente para v2).
- Los `body` se guardan en texto plano: pueden contener datos sensibles (definir política de redacción).
- Rotación manual: cambiar `API_KEY` y reiniciar.

## 10. Solución de problemas

| Síntoma | Causa | Solución |
|---|---|---|
| `Configuración inválida: falta API_KEY` y el proceso termina | Falta la variable | Define `API_KEY` antes de arrancar. |
| `ERR_PNPM_IGNORED_BUILDS` en `pnpm install` | pnpm 12 bloquea scripts de build | Crear `pnpm-workspace.yaml` con `allowBuilds` (ver §2) y reinstalar. |
| `EADDRINUSE` | Puerto ocupado | Cambiar `PORT`. |
| HTTP 413 | Cuerpo demasiado grande | Aumentar `BODY_LIMIT`. |
| HTTP 400 `INVALID_JSON` | JSON malformado | Corregir el cuerpo de la petición. |
| HTTP 401 | Clave incorrecta o ausente | Comprobar el header `x-api-key`. |
| Filas con `created_at` desfasadas 5 h | BD con datos antiguos en UTC | Migrar con el `UPDATE` de §7. |
