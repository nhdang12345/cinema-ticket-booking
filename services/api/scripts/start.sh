#!/bin/sh
# Khởi động service lõi trong container: migrate → (seed) → chạy server.
set -e

echo "==> Chạy migration"
npx knex migrate:latest

if [ "$SEED_ON_START" = "true" ]; then
  echo "==> Nạp dữ liệu mẫu (seed)"
  npx knex seed:run
fi

echo "==> Khởi động server"
exec node src/server.js