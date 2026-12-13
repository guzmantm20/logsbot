# Manual de despliegue en VPS compartido

> **Ruta recomendada:** despliegue con Docker en [manual-despliegue-docker.md](manual-despliegue-docker.md). Este documento queda como alternativa sin Docker (systemd + reverse proxy).

Cómo publicar **logsbot** en un VPS Linux que ya aloja otros proyectos, sin tocar sus configuraciones.

> Placeholders: `DOMAIN` (dominio del proyecto), `REPO_URL` (URL del repositorio), `PORT` (puerto interno, ejemplo `3100`), `<API_KEY>` (clave generada).

## 1. Requisitos y reconocimiento del VPS

Antes de instalar nada, identifica el entorno:

```bash
nginx -v 2>/dev/null || caddy version 2>/dev/null || echo "no hay reverse proxy instalado"
systemctl --version | head -1
ss -tulpn | grep -E ':(80|443)\b'
node -v      # debe ser >= 20
pnpm -v      # debe ser 12
git --version
```

| Elemento | Requisito |
|---|---|
| Sistema | Linux con `systemd` (referencia Debian/Ubuntu) |
| Node | >= 20 (instálalo con nvm, NodeSource o tu método habitual) |
| pnpm | 12 (`corepack enable && corepack prepare pnpm@latest --activate`, o `npm install -g pnpm@12`) |
| Reverse proxy | Nginx o Caddy (puede ya existir para otros proyectos) |
| `sqlite3` CLI | Para backups (`sudo apt-get install -y sqlite3`) |

**Regla de convivencia**: este proceso **no modifica** vhosts, sites ni configuraciones de otros proyectos. Solo se añade un fichero nuevo.

## 2. Aislamiento

Usuario de sistema y directorios dedicados:

```bash
sudo useradd --system --shell /usr/sbin/nologin --create-home --home-dir /opt/logsbot logsbot
sudo install -d -o logsbot -g logsbot -m 750 /var/lib/logsbot/data
sudo install -d -o root -g logsbot -m 750 /etc/logsbot
```

## 3. Instalación

```bash
sudo -u logsbot git clone <REPO_URL> /opt/logsbot
sudo -u logsbot pnpm --dir /opt/logsbot install --frozen-lockfile
sudo -u logsbot pnpm --dir /opt/logsbot build
```

Notas:
- El repositorio incluye `pnpm-workspace.yaml` con `allowBuilds` para `better-sqlite3` y `esbuild`: **sin ese fichero, `pnpm install` falla en servidor** (`ERR_PNPM_IGNORED_BUILDS`, pnpm 12 no es interactivo). Si el checkout no lo trae, créalo en `/opt/logsbot/pnpm-workspace.yaml` antes de instalar.
- `pnpm install --frozen-lockfile` no modifica el lockfile.

## 4. Configuración

Genera la clave y crea el fichero de entorno (fuera del repo, permisos restringidos):

```bash
sudo openssl rand -hex 32        # copia el valor para <API_KEY>
sudo tee /etc/logsbot/logsbot.env >/dev/null <<'EOF'
API_KEY=<API_KEY>
PORT=3100
HOST=127.0.0.1
DB_PATH=/var/lib/logsbot/data/logs.db
BODY_LIMIT=1mb
EOF
sudo chown root:logsbot /etc/logsbot/logsbot.env
sudo chmod 640 /etc/logsbot/logsbot.env
```

| Variable | Valor en producción |
|---|---|
| `API_KEY` | Obligatoria; sin ella el servicio no arranca |
| `PORT` | Puerto libre en loopback (verifica con `ss -tulpn \| grep :3100`) |
| `HOST` | `127.0.0.1` (nunca público directamente) |
| `DB_PATH` | `/var/lib/logsbot/data/logs.db` |
| `BODY_LIMIT` | Igual al `client_max_body_size` del proxy (por ejemplo `1mb`) |

## 5. Servicio systemd

```bash
sudo tee /etc/systemd/system/logsbot.service >/dev/null <<'EOF'
[Unit]
Description=API REST de logs (logsbot)
After=network.target

[Service]
Type=simple
User=logsbot
WorkingDirectory=/opt/logsbot
EnvironmentFile=/etc/logsbot/logsbot.env
ExecStart=/usr/bin/node dist/index.js
Restart=on-failure
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now logsbot
sudo systemctl status logsbot --no-pager
journalctl -u logsbot -n 20 --no-pager
```

Ajusta `ExecStart` al camino real de node (`command -v node`). Si en el VPS ya se usa **pm2** para otros servicios, es una alternativa válida: `pm2 start dist/index.js --name logsbot --cwd /opt/logsbot` y guarda con `pm2 save`.

## 6. Reverse proxy (sin afectar a otros proyectos)

### 6.1 Nginx

Crea un **fichero nuevo** (no edites los existentes):

```bash
sudo tee /etc/nginx/sites-available/logsbot.conf >/dev/null <<'EOF'
server {
    listen 80;
    server_name DOMAIN;

    location /api/ {
        proxy_pass http://127.0.0.1:3100;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        client_max_body_size 1m;
    }
}
EOF

sudo ln -s /etc/nginx/sites-available/logsbot.conf /etc/nginx/sites-enabled/logsbot.conf
sudo nginx -t && sudo systemctl reload nginx
```

Valida siempre con `nginx -t` antes del `reload`: un error de sintaxis no afecta a los sitios ya cargados.

### 6.2 Caddy

Crea un fichero de sitio nuevo (por ejemplo `/etc/caddy/sites-available/logsbot.caddy` o un bloque en tu `Caddyfile` existente, sin tocar el resto):

```
DOMAIN {
    reverse_proxy 127.0.0.1:3100
}
```

```bash
sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
```

### 6.3 TLS

- **Nginx + Certbot**: `sudo certbot --nginx -d DOMAIN` (emite el certificado y configura el TLS solo en este site).
- **Caddy**: automático con Let's Encrypt, sin pasos extra.

### 6.4 Firewall

```bash
sudo ufw allow 22/tcp && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp
sudo ufw enable
```

El puerto `3100` **no** se abre en el firewall: la app solo escucha en loopback.

## 7. Verificación post-despliegue

```bash
# con clave
curl -i -X POST https://DOMAIN/api/logs \
  -H 'Content-Type: application/json' \
  -H 'x-api-key: <API_KEY>' \
  -d '{"userid":"u-1","service":"smoke","type":"consult","send":"request","body":"{}"}'
# esperado: 201 Created {"id":...}

# sin clave
curl -i "https://DOMAIN/api/logs?from=2026-01-01"
# esperado: 401 Unauthorized

# consulta por rango
curl -i "https://DOMAIN/api/logs?from=$(date -d 'yesterday' +%F)&to=$(date +%F)" -H 'x-api-key: <API_KEY>'
# esperado: 200 {"count":...,"data":[...]}

# los demás proyectos siguen respondiendo
curl -I https://otro-proyecto.example
```

Estado del servicio y logs:

```bash
systemctl status logsbot
journalctl -u logsbot -f
```

## 8. Datos y backups

- La BD vive en `DB_PATH` (`/var/lib/logsbot/data/logs.db`) con WAL: también existen `logs.db-wal` y `logs.db-shm`.
- **Backup programado** con `sqlite3` (checkpoint automático):

```bash
sudo tee /usr/local/bin/logsbot-backup.sh >/dev/null <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
DB=/var/lib/logsbot/data/logs.db
OUT=/var/lib/logsbot/backups
mkdir -p "$OUT"
sqlite3 "$DB" ".backup $OUT/logs-$(date +%F).db"
find "$OUT" -name 'logs-*.db' -mtime +30 -delete
EOF
sudo chown root:logsbot /usr/local/bin/logsbot-backup.sh
sudo chmod 750 /usr/local/bin/logsbot-backup.sh
sudo install -d -o logsbot -g logsbot -m 750 /var/lib/logsbot/backups

sudo tee /etc/cron.d/logsbot-backup >/dev/null <<'EOF'
17 3 * * * logsbot /usr/local/bin/logsbot-backup.sh
EOF
sudo chmod 644 /etc/cron.d/logsbot-backup
```

**Prueba de restauración** (sin tocar la BD real):

```bash
sqlite3 /tmp/logsbot-restore-test.db ".restore /var/lib/logsbot/backups/logs-$(date +%F).db"
sqlite3 /tmp/logsbot-restore-test.db "SELECT COUNT(*) FROM logs;"
```

Restauración real: parar el servicio, reemplazar `logs.db*` por el backup, arrancar.

## 9. Actualización y rollback

Antes de cada actualización: **backup** (ver §8) y revisar los tags.

```bash
sudo systemctl stop logsbot
sudo -u logsbot git -C /opt/logsbot fetch --tags
sudo -u logsbot git -C /opt/logsbot checkout <TAG_NUEVO>
sudo -u logsbot pnpm --dir /opt/logsbot install --frozen-lockfile
sudo -u logsbot pnpm --dir /opt/logsbot build
sudo systemctl start logsbot
curl -i -X POST https://DOMAIN/api/logs -H 'Content-Type: application/json' -H 'x-api-key: <API_KEY>' \
  -d '{"userid":"u-1","service":"smoke","type":"consult","send":"request","body":"{}"}'
```

**Rollback** (misma secuencia con el tag anterior):

```bash
sudo systemctl stop logsbot
sudo -u logsbot git -C /opt/logsbot checkout <TAG_ANTERIOR>
sudo -u logsbot pnpm --dir /opt/logsbot install --frozen-lockfile
sudo -u logsbot pnpm --dir /opt/logsbot build
sudo systemctl start logsbot
```

## 10. Seguridad y recursos

- La API solo escucha en `127.0.0.1`; el acceso externo pasa por TLS en el proxy.
- `API_KEY` fuera del repo, permisos `640 root:logsbot`, nunca en el código ni en logs.
- **Rotación de clave**: editar `/etc/logsbot/logsbot.env`, `sudo systemctl restart logsbot` y distribuir la nueva clave a los clientes (corte breve).
- Límite de tamaño en ambos lados: `BODY_LIMIT` (app) y `client_max_body_size` (proxy).
- Opcional en Nginx: rate limiting por IP (`limit_req_zone` + `limit_req`) en el bloque `location /api/`.
- Disco: `df -h /var/lib/logsbot`; la BD crece sin límite (sin retención automática). Borrado manual:

  ```sql
  DELETE FROM logs WHERE created_at < '2026-01-01 00:00:00';
  ```

- Otros servicios del VPS se benefician de reiniciar solo `logsbot`; nada de `systemctl restart nginx/caddy` salvo al añadir el site.

## 11. Checklist de despliegue

- [ ] `node >= 20` y `pnpm 12` disponibles
- [ ] Usuario `logsbot` y directorios `/opt/logsbot`, `/var/lib/logsbot/data`
- [ ] `pnpm-workspace.yaml` presente con `allowBuilds`
- [ ] `pnpm install --frozen-lockfile` y `pnpm build` sin errores
- [ ] `/etc/logsbot/logsbot.env` con `API_KEY` generada, `640 root:logsbot`
- [ ] Servicio `logsbot` habilitado y `active`
- [ ] Site nuevo en el proxy; `nginx -t`/`caddy validate` OK; TLS emitido
- [ ] `curl` con clave → 201; sin clave → 401; consulta por rango → 200
- [ ] Firewall: 22/80/443 abiertos; `3100` cerrado al exterior
- [ ] Backup cron creado y restauración de prueba verificada
- [ ] Otros proyectos del VPS siguen respondiendo
