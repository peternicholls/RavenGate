#!/bin/sh
set -eu

tries=0
until php -r 'new PDO("mysql:host=".getenv("DB_HOST").";dbname=".getenv("DB_DATABASE"), getenv("DB_USERNAME"), getenv("DB_PASSWORD"));' >/dev/null 2>&1; do
  tries=$((tries + 1))
  if [ "$tries" -ge 60 ]; then
    echo 'entrypoint: the database did not become ready' >&2
    exit 1
  fi
  sleep 1
done

php artisan signal:check
php artisan migrate --force --no-interaction
exec "$@"
