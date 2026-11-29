#!/bin/sh
set -e
cd /var/www/html

# Gera e guarda a APP_KEY no volume se não foi informada no painel
if [ -z "$APP_KEY" ]; then
  KEY_FILE=storage/app/.app_key
  if [ ! -s "$KEY_FILE" ]; then
    echo "base64:$(head -c 32 /dev/urandom | base64)" > "$KEY_FILE"
    echo "[entrypoint] APP_KEY gerada e salva em $KEY_FILE"
  fi
  export APP_KEY="$(cat $KEY_FILE)"
fi

mkdir -p storage/framework/cache storage/framework/sessions storage/framework/views storage/logs storage/app/public
chown -R www-data:www-data storage bootstrap/cache

# Aguarda o PostgreSQL e roda as migrações
i=0
until php artisan migrate --force --no-interaction; do
  i=$((i+1))
  if [ "$i" -ge 20 ]; then echo "[entrypoint] Banco indisponível"; exit 1; fi
  echo "[entrypoint] Aguardando o banco de dados... ($i)"
  sleep 3
done

if [ "${SEED_DEMO:-false}" = "true" ]; then
  php artisan db:seed --force --no-interaction || true
fi

php artisan storage:link --force >/dev/null 2>&1 || true
php artisan config:cache
php artisan route:cache

exec "$@"
