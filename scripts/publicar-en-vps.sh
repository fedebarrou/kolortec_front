#!/usr/bin/env bash
# publicar-en-vps.sh — publica la web de Kolortec (contenedor kolortec_web) en ventas-vps desde un tar de `git archive`.
# Lo corre Fedev en SU terminal (no en Claude), con la ventana de deploy abierta.
#
# Uso (PowerShell, parado en el repo kolortec):
#   git archive --format=tar.gz -o "$env:TEMP\kolortec-dda45c6.tgz" dda45c6
#   scp "$env:TEMP\kolortec-dda45c6.tgz" scripts/publicar-en-vps.sh ventas-vps:/tmp/
#   ssh ventas-vps bash /tmp/publicar-en-vps.sh /tmp/kolortec-dda45c6.tgz
#
# Vuelta atrás (la imprime al final con los nombres exactos):
#   ssh ventas-vps bash /tmp/publicar-en-vps.sh --volver <sello>
#
# Qué hace: guarda la imagen actual con un tag pre-<sello> y una copia de /opt/kolortec en /opt/kolortec.prev-<sello>;
# extrae el código nuevo ENCIMA (no borra nada); build y arranque SÓLO de kolortec_web. Nunca --remove-orphans ni prune.
set -euo pipefail

DIR=/opt/kolortec
# Devuelve los archivos de la copia. Con rsync, exacto; sin rsync, encima (lo nuevo que sobre no molesta).
restaurar() { if command -v rsync >/dev/null; then rsync -a --delete "$1/" "$DIR/"; else cp -a "$1/." "$DIR/"; fi; }
SERVICIO=kolortec_web

VIEJO="${SERVICIO}_viejo"
IMAGEN=kolortec-web

existe() { docker container inspect "$1" >/dev/null 2>&1; }
anda() { sleep 5; [ "$(docker inspect -f '{{.State.Status}} {{.RestartCount}}' "$SERVICIO" 2>/dev/null)" = "running 0" ]; }

# Un `_viejo` que quedó de una corrida cortada. Se mira ANTES de tocar nada: solo, es el que atiende y recupera su nombre; con los dos, decide
# una persona (Caddy puede estar repartiendo entre la versión vieja y la nueva).
revisar_viejo() {
  existe "$VIEJO" || return 0
  if existe "$SERVICIO"; then
    echo "!! Quedó $VIEJO de una publicación cortada, junto a $SERVICIO. No toqué nada."
    # El sitio puede andar gracias al viejo: el consejo depende de cuál de los dos está sano, no de si la web responde.
    if anda; then
      echo "   $SERVICIO está sano: el que sobra es el viejo.  docker rm -f $VIEJO   y volvé a correr esto."
    elif [ "$(docker inspect -f '{{.State.Status}}' "$VIEJO" 2>/dev/null)" = "running" ]; then
      echo "   $SERVICIO NO está sano: atiende $VIEJO, no lo borres.  docker rm -f $SERVICIO   y volvé a correr esto (el viejo recupera su nombre)."
    else
      echo "   Ninguno de los dos está sano: no borres nada y mirá  docker ps -a | grep $SERVICIO"
    fi
    return 1
  fi
  docker rename "$VIEJO" "$SERVICIO" || { echo "!! No pude devolverle el nombre a $VIEJO. No toqué nada más."; return 1; }
  echo "== $VIEJO era el que atendía (publicación cortada): recuperó su nombre."
}

# Arranca el servicio con el compose de la carpeta actual; si el nuevo no arranca, vuelve solo al que estaba. Devuelve 0 sólo si el nuevo anda.
# Se llama con `||`, así que acá adentro `set -e` NO corta: cada paso que importa se comprueba a mano.
#  - Mismo proyecto de compose: compose reemplaza el contenedor. Si falla, se levanta de nuevo la imagen anterior.
#  - Otro proyecto (una vez, al ponerle `name: kolortec`, y de nuevo si se vuelve a una versión sin nombre): compose no puede tomar un nombre
#    ocupado. Se renombra el viejo —sigue atendiendo por su alias en la red—, se levanta el nuevo y recién ahí se saca el viejo.
levantar() {
  local actual nuevo antes pase=""
  nuevo="$(docker compose config | sed -n 's/^name: *//p' | head -1)"
  [ -n "$nuevo" ] || { echo "!! No pude leer el compose. No toqué nada."; return 1; }
  actual="$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$SERVICIO")" \
    && antes="$(docker inspect -f '{{.Image}}' "$SERVICIO")" && [ -n "$antes" ] \
    || { echo "!! No pude leer el contenedor $SERVICIO. No toqué nada."; return 1; }

  if [ "$actual" != "$nuevo" ]; then
    docker rename "$SERVICIO" "$VIEJO" || { echo "!! No pude renombrar $SERVICIO. No toqué nada: sigue atendiendo."; return 1; }
    pase=si
    echo "== $SERVICIO pasa del proyecto «$actual» a «$nuevo»"
  fi
  if docker compose up -d --no-deps --force-recreate "$@" "$SERVICIO" && anda; then
    [ -z "$pase" ] || docker rm -f "$VIEJO" >/dev/null || echo "!! El nuevo anda, pero no pude sacar $VIEJO: sacalo con  docker rm -f $VIEJO"
    return 0
  fi

  echo "!! El contenedor nuevo no arrancó. Vuelvo al anterior."
  docker tag "$antes" "$IMAGEN:latest" || true
  if [ -n "$pase" ]; then
    # Se saca sólo lo que se acaba de crear, y sólo si el viejo está ahí para tomar su lugar.
    if existe "$VIEJO"; then
      if existe "$SERVICIO"; then docker rm -f "$SERVICIO" >/dev/null || true; fi
      docker rename "$VIEJO" "$SERVICIO" || true
    fi
  else
    docker compose up -d --no-deps --no-build --force-recreate "$SERVICIO" || true
  fi
  if anda && [ "$(docker inspect -f '{{.Image}}' "$SERVICIO")" = "$antes" ]; then
    echo "   Atiende el anterior (${antes:7:12})."
  else
    echo "!!!! LA WEB PUEDE ESTAR CAÍDA: $SERVICIO no quedó andando. Mirá:  docker ps -a | grep $SERVICIO"
  fi
  return 1
}

volver() {
  local sello="$1" prev="/opt/kolortec.prev-$1" tag="kolortec-web:pre-$1"
  docker image inspect "$tag" >/dev/null || { echo "No existe la imagen $tag"; exit 1; }
  [ -d "$prev" ] || { echo "No existe $prev"; exit 1; }
  revisar_viejo || exit 1
  docker tag "$tag" "$IMAGEN:latest"
  restaurar "$prev"
  cd "$DIR/deploy"
  levantar --no-build || exit 1
  echo "Vuelta atrás hecha: $SERVICIO en $(docker inspect -f '{{.Image}}' "$SERVICIO" | cut -c8-19), estado $(docker inspect -f '{{.State.Status}}' "$SERVICIO")"
}

if [ "${1:-}" = "--volver" ]; then volver "${2:?Falta el sello, ej: 20261222-1800}"; exit 0; fi

TGZ="${1:?Uso: bash publicar-en-vps.sh /tmp/kolortec-<commit>.tgz}"
[ -f "$TGZ" ] || { echo "No encuentro $TGZ"; exit 1; }
[ -d "$DIR/deploy" ] || { echo "No encuentro $DIR/deploy"; exit 1; }

# 0) El tar trae lo que tiene que traer, antes de tocar nada.
LISTA="$(tar -tzf "$TGZ")"
for f in Dockerfile deploy/docker-compose.yml src/shared/utils/vistaPrevia.js src/shared/services/telefonosCuenta.js; do
  grep -qx "$f" <<<"$LISTA" || { echo "El tar no trae $f. No toqué nada."; exit 1; }
done

revisar_viejo || exit 1

SELLO="$(date -u +%Y%m%d-%H%M)"
PREV="/opt/kolortec.prev-$SELLO"
TAG="kolortec-web:pre-$SELLO"
ANTES="$(docker inspect -f '{{.Image}}' "$SERVICIO")"
echo "== Antes: $SERVICIO imagen ${ANTES:7:12}, arrancó $(docker inspect -f '{{.State.StartedAt}}' "$SERVICIO")"

# 1) Vuelta atrás lista ANTES del cambio.
docker tag "$ANTES" "$TAG"
cp -a "$DIR" "$PREV"
echo "== Guardado: imagen $TAG y copia $PREV"

# 2) Código nuevo encima.
tar -xzf "$TGZ" -C "$DIR"

# 3) Build y arranque sólo de kolortec_web.
cd "$DIR/deploy"
docker compose config -q
if ! docker compose build "$SERVICIO"; then
  echo "!! Falló el build. El contenedor sigue con la versión anterior. Devuelvo los archivos:"
  restaurar "$PREV"
  exit 1
fi
levantar || { echo "!! No arrancó. Para dejar también los archivos como estaban:  bash $0 --volver $SELLO"; exit 1; }
sleep 3

# 4) Verificación.
ESTADO="$(docker inspect -f '{{.State.Status}} reinicios={{.RestartCount}}' "$SERVICIO")"
DESPUES="$(docker inspect -f '{{.Image}}' "$SERVICIO")"
echo "== Después: $SERVICIO imagen ${DESPUES:7:12}, $ESTADO"
OK=1
docker exec "$SERVICIO" sh -c 'grep -l "X-Vista-Previa" /usr/share/nginx/html/assets/*.js' >/dev/null \
  && echo "   bundle con vista previa: sí" || { echo "   bundle con vista previa: NO"; OK=0; }
COD="$(curl -s -o /dev/null -w '%{http_code}' https://kolortec.com.ar/ || true)"
echo "   https://kolortec.com.ar/ → HTTP $COD"
[ "$COD" = "200" ] || OK=0
[[ "$ESTADO" == running\ reinicios=0 ]] || OK=0

echo
if [ "$OK" = 1 ]; then echo "PUBLICADO OK."; else echo "ALGO NO DIO BIEN: revisá arriba y, si hace falta, volvé atrás."; fi
echo "Vuelta atrás:  ssh ventas-vps bash /tmp/publicar-en-vps.sh --volver $SELLO"
