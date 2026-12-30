#!/bin/bash
# Arranca chrome aislado para ejecutar código de terceros (lib/yup-challenge.js): usuario
# nobody, sin red, sin capacidades y viendo solo /usr, el propio chrome y su perfil temporal.
# CHROME_REAL: ruta del binario. Playwright lo lanza como si fuera chrome.
set -e
if [ "$1" != --montado ]; then
  exec unshare --mount --propagation private "$0" --montado "$@"
fi
shift
perfil=
for a in "$@"; do case "$a" in --user-data-dir=*) perfil="${a#*=}" ;; esac; done
[ -d "$perfil" ] && [ -x "$CHROME_REAL" ] || { echo 'chrome-aislado: falta el perfil o CHROME_REAL' >&2; exit 64; }
chown -R 65534:65534 "$perfil"
# nobody no puede entrar en /root: se le montan las dos carpetas en /mnt, solo dentro de este proceso
mount -t tmpfs -o mode=755 tmpfs /mnt
mkdir /mnt/chrome /mnt/perfil
mount --bind "$(dirname "$CHROME_REAL")" /mnt/chrome
mount --bind "$perfil" /mnt/perfil
cd /
exec setpriv --reuid 65534 --regid 65534 --clear-groups --no-new-privs \
  bwrap --unshare-all --die-with-parent --cap-drop ALL \
  --clearenv --setenv HOME /tmp --setenv PATH /usr/bin:/bin \
  --ro-bind /usr /usr --symlink usr/lib /lib --symlink usr/lib64 /lib64 --symlink usr/bin /bin \
  --ro-bind-try /etc/fonts /etc/fonts --ro-bind /etc/ld.so.cache /etc/ld.so.cache \
  --proc /proc --dev /dev --tmpfs /tmp \
  --ro-bind /mnt/chrome /chrome --bind /mnt/perfil "$perfil" \
  "/chrome/$(basename "$CHROME_REAL")" "$@"
