<?php

namespace App\Signaling;

/** Used when no identity provider is configured. There is no anonymous access. */
class NoPrincipalVerifier implements PrincipalVerifier
{
    public function verify(?string $authorization): Principal
    {
        throw Refusal::unauthenticated();
    }
}
