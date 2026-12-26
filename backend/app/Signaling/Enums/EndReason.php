<?php

namespace App\Signaling\Enums;

enum EndReason: string
{
    case Left = 'left';
    case TimedOut = 'timed_out';
    case Rejected = 'rejected';
    case Superseded = 'superseded';
    case Failed = 'failed';
    case SenderLeft = 'sender_left';
    case SenderTimedOut = 'sender_timed_out';
    case SenderFailed = 'sender_failed';
    case Closed = 'closed';
    case Expired = 'expired';
}
