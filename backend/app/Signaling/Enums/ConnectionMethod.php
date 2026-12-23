<?php

namespace App\Signaling\Enums;

enum ConnectionMethod: string
{
    case Stream = 'stream';
    case Poll = 'poll';
}
