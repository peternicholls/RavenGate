<?php

namespace App\Signaling\Enums;

enum Role: string
{
    case Sender = 'sender';
    case Receiver = 'receiver';
}
