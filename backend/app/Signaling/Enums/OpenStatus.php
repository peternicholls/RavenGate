<?php

namespace App\Signaling\Enums;

/** What happened when a client asked to receive items. */
enum OpenStatus
{
    /** The request holds the session's connection. */
    case Held;
    /** The session already has a held connection, so this poll is answered at once. */
    case AlreadyConnected;
    /** Every place is taken. */
    case Full;
    /** An older request must close first. The client retries with its claim. */
    case Replacing;
    /** A newer request has taken this one's claim. */
    case Replaced;
    /** The session is over. */
    case Ended;
}
