<?php

namespace App\Signaling\Enums;

enum ConnectionStatus: string
{
    case Current = 'current';
    case Closing = 'closing';
}
