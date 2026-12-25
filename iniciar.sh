#!/usr/bin/env bash
cd "$(dirname "$(readlink -f "$0")")" || exit 1
if [ ! -x vendor/electron/electron ]; then
  echo "Electron não encontrado em vendor/electron. Veja o LEIAME.md." >&2
  exit 1
fi
# O auxiliar de sandbox do Chromium corta o caminho no primeiro espaço.
case "$(readlink -f vendor/electron/electron)" in *[[:space:]]*)
  echo "A pasta vendor precisa ficar em um caminho sem espaços. Veja o LEIAME.md." >&2
  exit 1 ;;
esac
if [ ! -u vendor/electron/chrome-sandbox ] && ! unshare -Ur true 2>/dev/null; then
  echo "O Linux está bloqueando a sandbox do navegador. Rode uma única vez:" >&2
  echo "  sudo \"$PWD/scripts/ativar-sandbox.sh\"" >&2
  exit 1
fi
unset ELECTRON_RUN_AS_NODE
exec vendor/electron/electron . "$@"
