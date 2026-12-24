#!/bin/sh
set -eu

export SQLITE_PATH=/var/lib/voxa/voxa.db
export MEDIA_LOCAL_DIR=/var/lib/voxa/uploads
cd /opt/voxa/app/apps/api
exec /usr/bin/node scripts/cleanup-retention.mjs
