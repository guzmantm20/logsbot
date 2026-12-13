# Roadmap

## Documentación

- [manual-de-uso.md](manual-de-uso.md) — Uso de la API: requisitos, configuración, endpoints, códigos, zona horaria, SQLite y seguridad.
- [manual-despliegue-docker.md](manual-despliegue-docker.md) — **Ruta recomendada**: despliegue en VPS con Docker, acceso directo `IP:3100`.
- [manual-despliegue-vps.md](manual-despliegue-vps.md) — Alternativa sin Docker: systemd + reverse proxy en VPS compartido.

## Planes

- [api-rest-logs](roadmap/plans/api-rest-logs.md) — API REST de ingesta de logs (Express + TypeScript + better-sqlite3) protegida con API key.
- [api-logs-search-range](roadmap/plans/api-logs-search-range.md) — Buscador por rango de fechas (hora Colombia) en GET /api/logs y manual de uso en docs.
- [manual-despliegue-vps](roadmap/plans/manual-despliegue-vps.md) — Manual de despliegue en VPS compartido (Nginx/Caddy, systemd, backups, actualización/rollback).
- [despliegue-vps-docker](roadmap/plans/despliegue-vps-docker.md) — Despliegue de logsbot en VPS con Docker, acceso directo IP:puerto sin proxy.
- [cierre-documentacion-docker](roadmap/plans/cierre-documentacion-docker.md) — Cierre y orden de la documentación de despliegue con Docker (O6, O7, enlaces e índice).
