<?php

namespace App\Signaling\Enums;

enum SessionStatus: string
{
    case Active = 'active';
    case Ended = 'ended';
}
