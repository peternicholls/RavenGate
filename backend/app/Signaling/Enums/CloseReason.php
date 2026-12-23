<?php

namespace App\Signaling\Enums;

/** Why a held request stopped waiting. */
enum CloseReason: string
{
    case Items = 'items';
    case Lifetime = 'lifetime';
    case Replaced = 'replaced';
    case SessionEnded = 'session_ended';
    case PrincipalExpired = 'principal_expired';
    case Disconnected = 'disconnected';
}
