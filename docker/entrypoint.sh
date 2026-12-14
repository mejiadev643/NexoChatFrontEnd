#!/bin/sh
set -e

# El compose monta un volumen sobre node_modules. Si se creó vacío en la
# primera ejecución, reinstalamos desde el lockfile antes de arrancar Next.
if [ ! -d node_modules/next ]; then
    echo "Dependencias de Node ausentes; instalando..."
    npm ci --legacy-peer-deps
fi

exec "$@"
