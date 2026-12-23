<?php

namespace App\Signaling\Enums;

enum MessageKind: string
{
    case Message = 'message';
    case Control = 'control';
}
