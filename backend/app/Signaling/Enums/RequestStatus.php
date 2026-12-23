<?php

namespace App\Signaling\Enums;

enum RequestStatus: string
{
    case Pending = 'pending';
    case Approved = 'approved';
    case Rejected = 'rejected';
    case Superseded = 'superseded';
    case Left = 'left';
    case TimedOut = 'timed_out';
    case SenderGone = 'sender_gone';
}
