# Plan: manual de despliegue en VPS compartido

Estado: aprobado. Implementa `build`, verifica `tester`.

## Alcance
Un documento operativo en español, `docs/manual-despliegue-vps.md`, para publicar `logsbot` en un VPS Linux que **ya aloja otros proyectos**, sin tocar sus configuraciones. Solo documentación: no cambia código ni configuración del repo (salvo el registro del plan en el roadmap).

## Supuestos
- VPS Linux con `systemd` (Debian/Ubuntu como referencia; comandos adaptables).
- Reverse proxy ya presente: **Nginx** como ruta principal y **Caddy** como alternativa; el manual incluye un paso de detección de lo instalado.
- Gestor de procesos: **systemd**; nota para `pm2` si ya se usa en el VPS.
- Node ≥ 20 y pnpm 12 (coherente con el proyecto).

## Contenido del manual
1. **Requisitos y reconocimiento del VPS**: comprobar `nginx -v`/`caddy version`, `systemctl`, puertos en uso (`ss -tulpn`), versiones de Node/pnpm.
2. **Aislamiento**: usuario de sistema `logsbot`, directorios `/opt/logsbot` (app) y `/var/lib/logsbot` (datos).
3. **Instalación**: clonar/rsync, `pnpm install --frozen-lockfile`, nota de `pnpm-workspace.yaml` con `allowBuilds` (pnpm 12 no es interactivo en servidor), `pnpm build`.
4. **Configuración**: `/etc/logsbot/logsbot.env` (permisos `600`, propietario `root:logsbot`) con `API_KEY`, `PORT`, `HOST=127.0.0.1`, `DB_PATH`, `BODY_LIMIT`; elección de puerto libre y su verificación.
5. **Servicio systemd**: unit con `EnvironmentFile`, `WorkingDirectory`, `ExecStart=node dist/index.js`, `Restart=on-failure`, usuario no privilegiado; `daemon-reload`, `enable`, `start`.
6. **Reverse proxy sin afectar a otros proyectos**: bloque `server` nuevo en `sites-available` (Nginx) o `site` nuevo (Caddy), proxy a `127.0.0.1:<PORT>`; `nginx -t` antes de `reload`; TLS con Certbot (`certonly`) o automático en Caddy. Reglas de no tocar vhosts existentes.
7. **Verificación post-despliegue**: `journalctl -u logsbot`, `curl` con y sin `x-api-key` (201/401), consulta por rango, comprobación de que los demás sitios siguen respondiendo.
8. **Datos y backups**: ubicación de `logs.db` (+ WAL), backup con `sqlite3 ... ".backup"` en cron con retención, prueba de restauración.
9. **Actualización y rollback**: backup previo, `git pull`/tag, `pnpm install --frozen-lockfile`, `pnpm build`, restart, verificación; rollback a tag anterior con rebuild y restart.
10. **Seguridad y recursos**: firewall 22/80/443, app solo en loopback, TLS obligatorio, rotación de `API_KEY`, límites de tamaño, monitorización de disco por crecimiento de logs (sin retención automática).
11. **Checklist final** de aceptación del despliegue.

## Ficheros afectados
- `docs/manual-despliegue-vps.md` (nuevo).
- Tras aprobación: `docs/roadmap/plans/manual-despliegue-vps.md` y una línea en `docs/roadmap.md`.

## Criterios de aceptación
1. Comandos copiables con placeholders explícitos (`DOMAIN`, `PORT`), sin secretos reales.
2. Incluye el paso de detección y la prohibición de modificar vhosts de otros proyectos; validación (`nginx -t`) antes de recargar.
3. Cubre instalación, servicio, proxy/TLS, backup/restauración, actualización/rollback y verificación con `curl`.
4. `tester` puede seguir el checklist contra un entorno de prueba sin tocar el código.

## Riesgos
- Variabilidad de distros/proxy/gestor: mitigado con pasos de detección y variantes Nginx/Caddy.
- `pnpm install` no interactivo en servidor: requiere `pnpm-workspace.yaml` con `allowBuilds` (documentado).
- Caída breve al reiniciar el servicio; backups antes de actualizar.
- Fuga de secretos: env fuera del repo con permisos restringidos, ejemplos con valores ficticios.

## Fuera de alcance
Docker/CI-CD, Ansible/IaC, VPS Windows, base de datos externa, retención automática de logs, alta disponibilidad multi-nodo.
