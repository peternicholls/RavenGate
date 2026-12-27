#!/bin/sh
set -eu

# Run migrations explicitly before starting the web workers.
tries=0
until php -r 'new PDO("mysql:host=".getenv("DB_HOST").";port=".(getenv("DB_PORT") ?: "3306").";dbname=".getenv("DB_DATABASE"), getenv("DB_USERNAME"), getenv("DB_PASSWORD"));' >/dev/null 2>&1; do
  tries=$((tries + 1))
  if [ "$tries" -ge 60 ]; then
    echo 'RavenGate database did not become ready' >&2
    exit 1
  fi
  sleep 1
done
php artisan migrate --force --no-interaction
php artisan signal:check
exec "$@"
