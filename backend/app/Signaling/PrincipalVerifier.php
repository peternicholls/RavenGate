<?php

namespace App\Signaling;

interface PrincipalVerifier
{
    /**
     * Verifies the Authorization header.
     *
     * @throws Refusal if it is missing, malformed or expired
     */
    public function verify(?string $authorization): Principal;
}
