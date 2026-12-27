<?php

namespace App\Identity;

use RuntimeException;

final class OidcFailure extends RuntimeException
{
    public function __construct(public readonly string $reason = 'failed')
    {
        parent::__construct('Identity verification failed.');
    }
}
