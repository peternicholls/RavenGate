# Build from the repository root.
FROM php:8.6-fpm-alpine@sha256:c4b07d9447585a52c9a8436ef86b416be68c9ba69cc6cfc174ad5a274be76499 AS runtime
RUN apk add --no-cache oniguruma \
    && apk add --no-cache --virtual .build-deps $PHPIZE_DEPS oniguruma-dev \
    && docker-php-ext-install -j$(nproc) mbstring pdo_mysql \
    && apk del .build-deps \
    && rm -f /usr/local/etc/php-fpm.d/*
COPY --from=composer:2.9.5@sha256:698d3801b2a622ace460c4743c781282fcbcb733a4cbf8b31c44731e846585e8 /usr/bin/composer /usr/local/bin/composer
COPY deploy/php/php.ini /usr/local/etc/php/conf.d/zz-ravengate.ini
COPY deploy/php/php-fpm.conf /usr/local/etc/php-fpm.d/ravengate.conf
COPY deploy/php/entrypoint.sh /usr/local/bin/ravengate-entrypoint
RUN chmod +x /usr/local/bin/ravengate-entrypoint
WORKDIR /var/www/html
COPY shared /var/www/shared
COPY backend/composer.json backend/composer.lock ./
RUN composer install --no-dev --no-interaction --no-progress --prefer-dist --no-scripts --no-autoloader
COPY backend/app ./app
COPY backend/bootstrap/app.php backend/bootstrap/providers.php ./bootstrap/
COPY backend/config ./config
COPY backend/database/migrations ./database/migrations
COPY backend/public ./public
COPY backend/resources ./resources
COPY backend/routes ./routes
COPY backend/artisan ./artisan
RUN mkdir -p bootstrap/cache storage/app/private storage/app/public storage/framework/cache/data storage/framework/sessions storage/framework/views storage/logs \
    && composer dump-autoload --no-dev --optimize --no-interaction \
    && chown -R www-data:www-data storage bootstrap/cache
ENTRYPOINT ["ravengate-entrypoint"]
CMD ["php-fpm"]
