FROM php:8.4-cli-alpine

RUN apk add --no-cache sqlite-libs \
    && apk add --no-cache --virtual .build-deps $PHPIZE_DEPS sqlite-dev \
    && docker-php-ext-install pdo_sqlite \
    && apk del .build-deps

WORKDIR /var/www/html

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
COPY . .
# Package discovery loads the configuration, which needs shared/ from the running container's mount.
RUN composer install --no-interaction --no-progress --prefer-dist --no-scripts

EXPOSE 8000
CMD ["php", "artisan", "serve", "--host=0.0.0.0", "--port=8000"]
