# Manual de despliegue en VPS con Docker

Publicar **logsbot** en un VPS Linux usando Docker, con acceso directo `http://IP_VPS:3100` (sin proxy, sin dominio, sin TLS).

> Placeholders: `IP_VPS` (IP del servidor), `REPO_URL` (URL del repositorio), `<API_KEY>` (clave generada).

## 1. Requisitos

| Elemento | Requisito |
|---|---|
| Docker | Docker Engine con plugin `docker compose` v2 (`docker compose version`) |
| Arquitectura | `x86_64` recomendado (ver §11 si es ARM) |
| Firewall | ufw o equivalente activo |
| Permisos | usuario con permisos docker (grupo `docker` o root) |

## 2. Reconocimiento

```bash
docker --version && docker compose version
uname -m                     # x86_64 = ok; aarch64 = ver §11
ss -tulpn | grep :3100 || echo "puerto 3100 libre"
```

El resto de proyectos del VPS no se tocan: solo se añade un contenedor y un puerto.

## 3. Instalación

```bash
git clone <REPO_URL> /opt/logsbot
cd /opt/logsbot

openssl rand -hex 32          # copia el valor para <API_KEY>
printf 'API_KEY=<API_KEY>\n' > .env
chmod 600 .env

mkdir -p data
# el contenedor corre como uid 1000 (usuario "node" de la imagen)
sudo chown -R 1000:1000 data

docker compose up -d --build
docker compose ps             # esperar STATUS: healthy
```

Notas:
- `.env` está en `.gitignore` y `.dockerignore`: **no se commitea ni se hornea en la imagen**.
- La primera vez descarga `node:26-slim` y construye la imagen (pnpm 12.16.1 fijado dentro de la imagen; el pnpm del host no se usa ni se toca).

## 4. Configuración

| Variable | Dónde se define | Valor |
|---|---|---|
| `API_KEY` | `.env` (obligatoria) | Clave generada con `openssl rand -hex 32` |
| `HOST` | `compose.yaml` | `0.0.0.0` (obligatorio dentro del contenedor) |
| `PORT` | `compose.yaml` | `3100` (cambiar también `ports` si se mueve) |
| `DB_PATH` | `compose.yaml` | `/var/lib/logsbot/data/logs.db` (bind mount `./data`) |
| `BODY_LIMIT` | `compose.yaml` | `1mb` (no hay proxy: el límite lo aplica la app) |

Para cambiar el puerto: editar `ports` y `PORT` en `compose.yaml` y repetir §6 (firewall).

## 5. Verificación

Referencia de endpoints, cuerpos y códigos: [manual-de-uso.md](manual-de-uso.md) §6.

```bash
# con clave
curl -i -X POST http://IP_VPS:3100/api/logs \
  -H 'Content-Type: application/json' \
  -H 'x-api-key: <API_KEY>' \
  -d '{"userid":"u-1","service":"smoke","type":"consult","send":"request","body":"{}"}'
# esperado: 201 Created {"id":...}

# sin clave
curl -i "http://IP_VPS:3100/api/logs?from=2026-01-01"
# esperado: 401 Unauthorized

# consulta por rango (hora Bogotá)
curl -i "http://IP_VPS:3100/api/logs?from=2026-12-01&to=2026-12-31" -H 'x-api-key: <API_KEY>'
# esperado: 200 {"count":...,"data":[...]}

# salud y logs
docker compose ps
docker compose logs --tail 50 logsbot
```

## 6. Firewall

```bash
sudo ufw allow 22/tcp
sudo ufw allow 3100/tcp
sudo ufw --force enable
sudo ufw status
```

El acceso es directo por IP, así que **3100 debe quedar abierto**. No se abren 80/443 (no se usan). Cerrar cualquier otro puerto innecesario.

## 7. Operación

| Acción | Comando |
|---|---|
| Estado | `docker compose ps` |
| Logs en vivo | `docker compose logs -f logsbot` |
| Reiniciar | `docker compose restart` |
| Parar (los datos persisten) | `docker compose down` |
| Levantar | `docker compose up -d` |
| Consultar la BD (host) | `sqlite3 data/logs.db "SELECT COUNT(*) FROM logs;"` (requiere `apt-get install -y sqlite3`) |

## 8. Backups

La BD usa **WAL**: nunca copiar `logs.db` en caliente; usar `.backup` (snapshot consistente).

```bash
sudo apt-get install -y sqlite3
sudo tee /usr/local/bin/logsbot-backup.sh >/dev/null <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
DB=/opt/logsbot/data/logs.db
OUT=/opt/logsbot/backups
mkdir -p "$OUT"
# fecha en hora de Colombia (UTC-5), coherente con created_at
sqlite3 "$DB" ".backup $OUT/logs-$(date -u -d '-5 hours' +%F).db"
find "$OUT" -name 'logs-*.db' -mtime +30 -delete
EOF
sudo chmod 750 /usr/local/bin/logsbot-backup.sh

sudo tee /etc/cron.d/logsbot-backup >/dev/null <<'EOF'
17 3 * * * root /usr/local/bin/logsbot-backup.sh
EOF
sudo chmod 644 /etc/cron.d/logsbot-backup
```

**Alternativa sin `sqlite3` en el host** (usa el driver que ya trae el contenedor):

```bash
docker compose exec logsbot node -e "const D=require('better-sqlite3');(async()=>{const db=new D(process.env.DB_PATH);await db.backup('/var/lib/logsbot/data/logs-'+new Date(Date.now()-5*3600e3).toISOString().slice(0,10)+'.db');db.close();console.log('backup ok')})()"
mkdir -p backups
mv data/logs-*.db backups/
```

Ambas alternativas nombran el fichero con la fecha en **hora de Colombia (UTC-5)**, igual que `created_at`; en un VPS con hora UTC ese nombre puede diferir del calendario local del host (p. ej. la noche del día 12 se archiva como `…-12-12` a las 23:xx y como `…-12-13` pasadas las 05:00 UTC). El patrón `logs-*.db` **no** coincide con la BD viva `logs.db`, así que el `mv` nunca la arrastra. La retención `find … -mtime +30` sí usa la hora local del host, no UTC-5 (desfase máximo de 5 h en el corte de 30 días).

**Prueba de restauración** (sin tocar la BD real):

```bash
sqlite3 /tmp/logsbot-restore-test.db ".restore backups/logs-$(date -u -d '-5 hours' +%F).db"
sqlite3 /tmp/logsbot-restore-test.db "SELECT COUNT(*) FROM logs;"
```

**Restauración real**: `docker compose down`, borrar `data/logs.db-wal` y `data/logs.db-shm`, copiar el backup como `data/logs.db`, `sudo chown 1000:1000 data/logs.db`, `docker compose up -d`.

## 9. Actualización y rollback

```bash
cd /opt/logsbot
git fetch --tags
docker compose down
git checkout <TAG_NUEVO>
docker compose up -d --build
# smoke test (§5)
```

**Rollback**: misma secuencia con `<TAG_ANTERIOR>`.

Cada build genera una imagen local. El nombre de la imagen es `<directorio>-logsbot` (p. ej. `logsbot-logsbot` si el repo está en `/opt/logsbot`); confirmarlo con:

```bash
docker images --filter reference='*logsbot*'
docker tag logsbot-logsbot:latest logsbot-logsbot:v1.1.0
```

## 10. Seguridad

- **Sin TLS (aceptado en este despliegue)**: la `API_KEY` viaja **en claro por HTTP**. Si el tráfico cruza redes no fiables, añadir TLS (certificado autofirmado o un reverse proxy futuro). Mitigación actual: firewall, puerto no estándar, clave fuerte.
- Puerto `0.0.0.0` expuesto → escaneos; el firewall es obligatorio.
- `API_KEY` solo en `.env` (`600`), nunca en git ni en la imagen.
- **Rotación de clave**: editar `.env`, `docker compose up -d` (recrea el contenedor con la nueva env), distribuir la nueva clave.
- El contenedor corre como usuario **no root** (`node`, uid 1000).
- Sin rate limiting (pendiente para v2).
- Disco: `du -sh data`; imágenes: `docker system df`; limpiar versiones viejas: `docker image prune`.

## 11. Solución de problemas

| Síntoma | Causa | Solución |
|---|---|---|
| `error during connect ... docker.sock` | sin permisos docker | usuario en grupo `docker` o usar `sudo` |
| `no configuration file provided` | no estás en el directorio | `cd /opt/logsbot` |
| Falta `API_KEY` / error de configuración | `.env` no creado | crear `.env` (§3) |
| `unreachable`/`unhealthy` | revisar logs | `docker compose logs logsbot` |
| `EACCES` al escribir la BD | `data/` no es del uid 1000 | `sudo chown -R 1000:1000 data` |
| Puerto ocupado | otro servicio en 3100 | `ss -tulpn \| grep :3100`; cambiar `ports` en `compose.yaml` |
| Falla el build de `better-sqlite3` | VPS ARM sin prebuilt | `uname -m`; instalar toolchain (python/make/g++) o usar VPS x86_64 |
| `ERR_PNPM_*` en el build | no debería ocurrir (pnpm fijado en la imagen) | `docker compose build --no-cache` y revisar el log |
| No arranca tras reboot | daemon docker parado | `sudo systemctl enable --now docker` |

## 12. Checklist de despliegue

- [ ] Docker + compose v2 instalados
- [ ] Puerto 3100 libre antes de levantar
- [ ] Repo clonado; `.env` con `API_KEY` generada, permisos `600`
- [ ] `data/` con propietario `1000:1000`
- [ ] `docker compose up -d --build` → estado `healthy`
- [ ] `curl` con clave → 201; sin clave → 401; consulta por rango → 200
- [ ] Firewall: 22 + 3100 abiertos; 80/443 cerrados
- [ ] Imagen sin `.env` ni `data` (revisar log del build / `docker history`)
- [ ] Backup cron creado y restauración de prueba verificada
- [ ] Tras reiniciar el host, el contenedor arranca solo
