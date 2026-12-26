<?php

namespace App\Signaling;

use Monolog\Formatter\FormatterInterface;
use Monolog\LogRecord;

/**
 * Applies the same field list to everything written to the signaling log, including messages from
 * the framework and packages.
 */
class RedactingFormatter implements FormatterInterface
{
    public function format(LogRecord $record): string
    {
        return json_encode([
            'time' => $record->datetime->format('Y-m-d\TH:i:s.uP'),
            'level' => $record->level->getName(),
            'event' => EventLogger::event($record->message),
        ] + EventLogger::fields($record->context), JSON_THROW_ON_ERROR)."\n";
    }

    public function formatBatch(array $records): string
    {
        return implode('', array_map($this->format(...), $records));
    }
}
