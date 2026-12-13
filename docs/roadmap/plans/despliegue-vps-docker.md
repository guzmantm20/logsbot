# Plan: despliegue de logsbot en VPS con Docker (IP:puerto directo)

Estado: aprobado (alcance A–E, sin `docs/README.md`). Implementa `build`, verifica `tester`.

Revisión 2: **verificada localmente** (build OK, imagen 277 MB sin devDependencies, paridad funcional completa). Pendiente smoke final en VPS (checklist §12 del manual: compose real, healthcheck, reboot, firewall, backup/restore).

## Decisiones
- **Sin proxy, sin dominio, sin TLS**: acceso directo `http://IP_VPS:3100`. Aceptado explícitamente → riesgo documentado (ver Riesgos).
- Puerto **3100** (coherente con los manuales), publicado en `0.0.0.0:3100`.
- **Repo sigue en pnpm** (lockfile intacto, sin migración a npm, `AGENTS.md` sin tocar): pnpm se usa **solo dentro de la imagen**, con versión fijada.
- **Sin cambios en `src/`**: la app ya acepta `HOST`/`PORT`/`DB_PATH` por env.
- Bind mount `./data:/var/lib/logsbot/data` para la BD (transparencia y backups).
- Nuevo manual `docs/manual-despliegue-docker.md`; en el manual systemd existente se añade una nota indicando la vía Docker como recomendada (el bare-metal queda como alternativa).

## Contratos

**`Dockerfile`** (3 stages, Debian slim para prebuilt de better-sqlite3, sin compilar):
```dockerfile
FROM node:26-slim AS proddeps
WORKDIR /app
RUN (corepack enable || (npm install -g corepack@latest && corepack enable)) \
    && corepack prepare pnpm@12.16.1 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --prod

FROM node:26-slim AS build
WORKDIR /app
RUN (corepack enable || (npm install -g corepack@latest && corepack enable)) \
    && corepack prepare pnpm@12.16.1 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY tsconfig.json ./
COPY src ./src
RUN pnpm build

FROM node:26-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/dist ./dist
COPY --from=proddeps /app/node_modules ./node_modules
COPY package.json ./
USER node
EXPOSE 3100
CMD ["node", "dist/index.js"]
```
- Si el image no trae corepack (Node 26): fallback `npm install -g corepack@latest && corepack enable` antes de `prepare`.
- pnpm fijado en `12.16.1` (la que generó el lockfile).
- **Stage `proddeps`** (revisión tras verificación): el runtime copia `node_modules` de `proddeps`, no de `build`, para que la imagen final no incluya `typescript`, `tsx` ni `@types/*`. Coste: un `pnpm install` adicional en el build (no afecta al runtime).

**`compose.yaml`**:
```yaml
services:
  logsbot:
    build: .
    ports: ["3100:3100"]
    environment:
      HOST: 0.0.0.0        # dentro del contenedor debe ser 0.0.0.0
      PORT: "3100"
      DB_PATH: /var/lib/logsbot/data/logs.db
      BODY_LIMIT: 1mb
    env_file: [.env]        # solo API_KEY, nunca en la imagen
    volumes: ["./data:/var/lib/logsbot/data"]
    restart: unless-stopped
    healthcheck:
      test: ["CMD","node","-e","fetch('http://127.0.0.1:3100/api/logs').then(r=>process.exit(r.status===401?0:1)).catch(()=>process.exit(1))"]
      interval: 30s
      timeout: 5s
      retries: 3
```

**`.dockerignore`**: `node_modules`, `dist`, `data`, `.env`, `.git`, `docs`, `*.md` — **imprescindible para no hornear secretos ni datos en la imagen**.

**Pasos VPS (documentados en el manual, ejecutados por el usuario)**: instalar Docker si falta (aprobación explícita), clonar en `/opt/logsbot`, generar `.env` (`openssl rand -hex 32`, chmod 600), `chown -R 1000:1000 data` (el usuario `node` del image, uid 1000), `docker compose up -d --build`, firewall (`ufw allow 22/tcp` + `3100/tcp`, **sin** 80/443), verificación con `curl`, backups (`docker exec ... sqlite3 ... .backup` por ser WAL-safe), actualización (`git pull` + `docker compose up -d --build`) y rollback (checkout del tag anterior + rebuild). Coexistencia: solo se añade un contenedor y un puerto; nada de otros proyectos.

## Ficheros afectados
- `Dockerfile`, `compose.yaml`, `.dockerignore` (nuevos)
- `docs/manual-despliegue-docker.md` (nuevo)
- `docs/manual-despliegue-vps.md` (nota de cabecera: alternativa sin Docker)
- Tras aprobación: `docs/roadmap/plans/despliegue-vps-docker.md` + línea en `docs/roadmap.md`

## Criterios de aceptación
1. `docker compose up -d --build` levanta y responde `http://IP:3100`.
2. Paridad funcional: POST 201, sin clave 401, GET rango 200, errores 400/404/413.
3. Datos persisten tras `docker compose down` + `up` (bind mount).
4. Tras reiniciar el host, el contenedor arranca solo (`restart: unless-stopped`).
5. La imagen **no contiene** `.env` ni `data` (verificable con `docker history`/inspección).
6. `API_KEY` solo desde `.env`; `HOST=0.0.0.0` dentro del contenedor.
7. Firewall solo SSH + 3100; 80/443 cerrados.
8. Backup y restauración del volumen probados.
9. Manual nuevo ejecutable paso a paso; nota en el manual antiguo.
10. `src/` sin cambios (diff limpio).
11. La imagen runtime **no contiene** dependencias de desarrollo (`tsc`, `tsx`, `@types/*`); tamaño menor que la imagen de 2 stages.
12. Manual: el backup alternativo sin `sqlite3` crea `backups/` antes de mover; el nombre real de la imagen (`<directorio>-logsbot`) es el usado en los comandos de etiquetado.

## Riesgos
- **Seguridad (destacado)**: sin TLS, la `API_KEY` viaja **en claro por HTTP** desde el cliente. Mitigación: firewall, puerto no estándar, clave fuerte, `x-api-key` obligatoria; recomendar añadir TLS (certificado autofirmado o reverse proxy futuro) si el tráfico sale de la red interna.
- Puerto `0.0.0.0` expuesto: escaneos; firewall obligatorio.
- `better-sqlite3` nativo: si el VPS es **ARM**, no hay prebuilt → compilar (python/make/g++) o reconsiderar imagen.
- Permisos del bind mount (uid 1000) — paso explícito en el manual.
- Docker ausente en el VPS → instalación (aprobación explícita).
- **Verificación limitada**: el host Windows puede no tener Docker; si no, la verificación local se reduce a revisión de configuración y el smoke final se hace en el VPS con el checklist.

## Fuera de alcance
Proxy/TLS/dominio, registry de imágenes (rollback por rebuild de tag), orquestación, CI/CD, retención de logs, rate limiting, migración de datos existentes.
