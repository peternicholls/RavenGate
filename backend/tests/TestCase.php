<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use RuntimeException;

abstract class TestCase extends BaseTestCase
{
    /**
     * Some tests rebuild the database, so refuse any that is not marked as disposable.
     */
    public function createApplication()
    {
        $app = parent::createApplication();
        $connection = $app['config']['database.default'];
        $database = $app['config']["database.connections.{$connection}.database"];

        if ($database !== ':memory:' && $database !== getenv('SIGNALING_DISPOSABLE_DATABASE')) {
            throw new RuntimeException('Tests may only use a database marked as disposable.');
        }

        return $app;
    }
}
