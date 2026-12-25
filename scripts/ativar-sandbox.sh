#!/usr/bin/env bash
# Ativa a proteção (sandbox) do Electron e do Chromium deste projeto.
# O Ubuntu recente bloqueia o método padrão; a alternativa oficial é um auxiliar com dono root.
# Uso: sudo ./scripts/ativar-sandbox.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Rode com sudo." >&2; exit 1; }
cd "$(dirname "$(readlink -f "$0")")/../vendor"
[ -f chrome-linux64/chrome-sandbox ] || cp chrome-linux64/chrome_sandbox chrome-linux64/chrome-sandbox
for f in electron/chrome-sandbox chrome-linux64/chrome-sandbox; do
  chown root:root "$f"
  chmod 4755 "$f"
  echo "ok: $f"
done
