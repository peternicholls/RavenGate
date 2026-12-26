<?php

namespace Tests\Feature\Signaling;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Rehearses an upgrade, a rollback and a second upgrade of a database that already holds records. */
class MigrationRehearsalTest extends TestCase
{
    private const MIGRATION = 'database/migrations/2026_12_23_000001_create_signaling_tables.php';

    /** @return list<string> this database only: MariaDB would otherwise list every database the account can see */
    private function tables(): array
    {
        return Schema::getTableListing(Schema::getCurrentSchemaListing(), false);
    }

    /** Leaves an empty, complete database for the tests that follow, even after a failure. */
    protected function tearDown(): void
    {
        $this->artisan('migrate:fresh')->run();
        parent::tearDown();
    }

    /** @return array<string, mixed> every table that existed before, with its structure and rows */
    private function existing(): array
    {
        $tables = array_filter($this->tables(), fn (string $table) => ! str_starts_with($table, 'signal_') && $table !== 'migrations');
        sort($tables);

        return array_combine($tables, array_map(fn (string $table) => [
            Schema::getColumns($table), Schema::getIndexes($table), Schema::getForeignKeys($table), DB::table($table)->get()->all(),
        ], $tables));
    }

    /** @return list<string> */
    private function signalTables(): array
    {
        return array_values(array_filter($this->tables(), fn (string $table) => str_starts_with($table, 'signal_')));
    }

    private function signalStructure(): array
    {
        return array_map(fn (string $table) => [$table, Schema::getColumns($table), Schema::getIndexes($table), Schema::getForeignKeys($table)], $this->signalTables());
    }

    public function test_existing_records_survive_an_upgrade_a_rollback_and_a_second_upgrade(): void
    {
        // Start from the application as it was before this feature.
        $this->artisan('migrate:fresh')->assertSuccessful();
        $this->artisan('migrate:rollback', ['--path' => self::MIGRATION])->assertSuccessful();
        $this->assertSame([], $this->signalTables());

        for ($index = 1; $index <= 3; $index++) {
            DB::table('users')->insert([
                'name' => "Synthetic {$index}", 'email' => "user{$index}@example.test", 'password' => Str::random(60),
                'created_at' => '2026-01-01 00:00:00', 'updated_at' => '2026-01-01 00:00:00',
            ]);
        }
        DB::table('cache')->insert(['key' => 'synthetic', 'value' => 'kept', 'expiration' => 2_000_000_000]);
        $before = $this->existing();
        $this->assertCount(3, $before['users'][3]);

        $this->artisan('migrate', ['--force' => true])->assertSuccessful();
        $this->assertCount(12, $this->signalTables());
        $this->assertEquals($before, $this->existing());
        $structure = $this->signalStructure();
        $this->assertTrue(Schema::hasColumns('signal_sessions', ['present_until', 'direct_negotiation']));
        $this->assertTrue(Schema::hasIndex('signal_sessions', ['principal_id', 'status', 'present_until']));

        // Roll back with signaling records present, as after real use.
        $principal = DB::table('signal_principals')->insertGetId(['identity_hash' => str_repeat('a', 64)]);
        DB::table('signal_shares')->insert(['id' => $share = (string) Str::uuid(), 'owner_id' => $principal, 'code_hash' => str_repeat('b', 64), 'status' => 'open', 'expires_at' => '2027-01-01 00:00:00']);
        $participant = DB::table('signal_participants')->insertGetId(['share_id' => $share, 'principal_id' => $principal, 'role' => 'sender']);
        DB::table('signal_sessions')->insert([
            'participant_id' => $participant, 'principal_id' => $principal, 'status' => 'active', 'start_position' => 0, 'last_position' => 0,
            'last_contact_at' => '2026-01-01 00:00:00', 'present_until' => '2026-01-01 00:10:00', 'direct_negotiation' => 1,
        ]);
        $this->artisan('migrate:rollback', ['--path' => self::MIGRATION])->assertSuccessful();
        $this->assertSame([], $this->signalTables());
        $this->assertEquals($before, $this->existing());

        $this->artisan('migrate', ['--force' => true])->assertSuccessful();
        $this->assertEquals($structure, $this->signalStructure());
        $this->assertSame(1, DB::table('signal_capacity')->count());
        $this->assertSame(0, DB::table('signal_shares')->count());
        $this->assertEquals($before, $this->existing());
    }
}
