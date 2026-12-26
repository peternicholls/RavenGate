<?php

namespace App\Signaling\Enums;

/** What a browser reports about its direct connection. */
enum DirectState: string
{
    case Connected = 'connected';
    case Lost = 'lost';
}
