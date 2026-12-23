<?php

namespace App\Signaling\Enums;

enum ShareStatus: string
{
    case Open = 'open';
    case Closed = 'closed';
    case Expired = 'expired';
}
