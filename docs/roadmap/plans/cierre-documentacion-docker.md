# Plan: cierre y orden de la documentación de despliegue con Docker

Estado: aprobado (alcance A–E, sin `docs/README.md`). Implementa `build`, verifica `tester`.

## Alcance
Solo documentación en `docs/`. Sin cambios en código, `Dockerfile`, `compose.yaml` ni en el funcionamiento descrito.

## Cambios

**A. Cierre de O6 — backup y restauración con el mismo patrón**
- `docs/manual-despliegue-docker.md` §8: la alternativa sin `sqlite3` escribe `logs-<fecha>.db` (igual que el script principal) en vez de `backup-<fecha>.db`; el `mv` pasa a `mv data/logs-*.db backups/`.
- Resultado: el ejemplo de restauración vale para ambas alternativas.

**B. Cierre de O7 (documental)**
- Una línea en §8: la retención `find … -mtime +30` usa la hora local del host, no UTC-5.

**C. Enlaces cruzados**
- `docs/manual-de-uso.md` (cabecera): enlace a `docs/manual-despliegue-docker.md` para publicar en el VPS.
- `docs/manual-despliegue-docker.md` (§5): enlace a `docs/manual-de-uso.md` §6 (endpoints y códigos).
- `docs/manual-despliegue-vps.md`: sin cambios (ya enlaza al manual Docker).

**D. Orden del índice**
- `docs/roadmap.md`: añadir sección **Documentación** (uso, despliegue Docker, despliegue VPS alternativa) antes de la lista de planes.

**E. Estado del plan**
- `docs/roadmap/plans/despliegue-vps-docker.md`: nota de estado "revisión 2 verificada localmente; pendiente smoke en VPS (§12)".

## Ficheros afectados
- `docs/manual-de-uso.md`
- `docs/manual-despliegue-docker.md`
- `docs/roadmap.md`
- `docs/roadmap/plans/despliegue-vps-docker.md`

`src/`, `Dockerfile` y `compose.yaml` intactos.

## Criterios de aceptación
1. Sin enlaces rotos entre manuales e índice (referencias verificadas).
2. O6 cerrado: backup y restauración comparten el patrón `logs-<fecha>.db` en ambas alternativas.
3. O7 documentado.
4. `roadmap.md` indexa los 3 manuales; el plan refleja el estado real.
5. Ningún cambio en `src/`, `Dockerfile` ni `compose.yaml`.

## Riesgos
Ninguno funcional: documentación. Un cambio mal redactado podría dejar un enlace roto o un ejemplo inconsistente (verificado en el criterio 1).

## Fuera de alcance
`docs/README.md` índice raíz (descartado), cambios de código, configuración, verificación del smoke en VPS.
