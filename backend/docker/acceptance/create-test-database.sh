#!/bin/sh
# Runs once, when the acceptance database is first created.
set -eu
mariadb -uroot -p"${MARIADB_ROOT_PASSWORD}" <<SQL
CREATE DATABASE ravengate_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
GRANT ALL PRIVILEGES ON ravengate_test.* TO '${MARIADB_USER}'@'%';
SQL
