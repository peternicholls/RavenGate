<?php

namespace App\Identity;

use Illuminate\Session\DatabaseSessionHandler;

/** Store an opaque session and cleanup times. Never store request or identity attributes in the clear. */
final class PrivateDatabaseSessionHandler extends DatabaseSessionHandler
{
    protected function getDefaultPayload($data)
    {
        $now = $this->currentTime();
        $request = $this->container?->bound('request') ? $this->container->make('request') : null;
        $expiry = $request?->hasSession() ? $request->session()->get('raven.identity.expires_at') : null;

        return [
            'payload' => base64_encode($data),
            'last_activity' => $now,
            // Public sign-in state needs only the 10-minute OIDC exchange and a small grace period.
            'purge_at' => is_int($expiry) ? min($expiry, $now + 8 * 3600) : $now + 900,
        ];
    }
}
