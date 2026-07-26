#!/bin/sh
set -eu

mkdir -p /data/projects /data/shared /data/.sharedbrain

if [ ! -e /data/projects/sharedbrain/project.yaml ]; then
  cp -R /app/projects/. /data/projects/
fi

if [ ! -e /data/shared/README.md ]; then
  cp -R /app/shared/. /data/shared/
fi

exec "$@"
