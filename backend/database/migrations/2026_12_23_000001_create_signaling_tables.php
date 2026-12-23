<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Tables for the signaling control plane. Times are UTC with microseconds. Hashes are keyed with a
 * secret that is not stored here. No column holds file content, a network address or a join code.
 */
return new class extends Migration
{
    private const TABLES = [
        'signal_principals', 'signal_shares', 'signal_participants', 'signal_sessions', 'signal_connections',
        'signal_claims', 'signal_capacity', 'signal_messages', 'signal_message_ids', 'signal_join_throttles',
        'signal_join_attempts', 'signal_events',
    ];

    public function up(): void
    {
        Schema::create('signal_principals', function (Blueprint $table) {
            $table->id();
            $table->char('identity_hash', 64)->unique();
        });

        Schema::create('signal_shares', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignId('owner_id')->constrained('signal_principals');
            $table->char('code_hash', 64);
            $table->string('status', 16);
            $table->dateTime('expires_at', 6)->index();
            $table->unsignedBigInteger('next_position')->default(1);
            $table->unsignedInteger('negotiation')->default(1);
            $table->unsignedBigInteger('negotiation_position')->default(1);
            $table->boolean('offer_accepted')->default(false);
            $table->boolean('answer_accepted')->default(false);
            $table->unsignedInteger('active_transfer_negotiation')->nullable();
            $table->unsignedInteger('completed_negotiation')->nullable();
            $table->boolean('sender_confirmed')->default(false);
            $table->boolean('receiver_confirmed')->default(false);
            // Refers to signal_participants, which is created next and refers back to this table.
            $table->unsignedBigInteger('approved_participant_id')->nullable();
            $table->dateTime('locked_at', 6)->nullable();
            $table->dateTime('failures_counted_from', 6)->nullable();
        });

        Schema::create('signal_participants', function (Blueprint $table) {
            $table->id();
            $table->foreignUuid('share_id')->constrained('signal_shares');
            $table->foreignId('principal_id')->constrained('signal_principals');
            $table->string('role', 16);
            $table->string('request_status', 16)->nullable();
            $table->uuid('request_id')->nullable();
            $table->unsignedSmallInteger('candidates_used')->default(0);
            $table->unique(['share_id', 'principal_id', 'role']);
        });

        Schema::create('signal_sessions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('participant_id')->constrained('signal_participants');
            $table->foreignId('principal_id')->constrained('signal_principals');
            $table->string('status', 16);
            $table->string('end_reason', 24)->nullable();
            $table->unsignedBigInteger('start_position');
            $table->unsignedBigInteger('last_position');
            $table->unsignedBigInteger('sent_position')->nullable();
            $table->unsignedBigInteger('applied_position')->nullable();
            $table->unsignedInteger('negotiation_used')->nullable();
            $table->unsignedBigInteger('trimmed_position')->default(0);
            $table->dateTime('last_contact_at', 6);
            $table->dateTime('present_until', 6);
            $table->unsignedInteger('direct_negotiation')->nullable();
            $table->dateTime('opening_window_at', 6)->nullable();
            $table->unsignedSmallInteger('stream_openings')->default(0);
            $table->string('last_method', 16)->nullable();
            $table->index(['participant_id', 'status']);
            $table->index(['principal_id', 'status', 'present_until']);
        });

        Schema::create('signal_connections', function (Blueprint $table) {
            $table->char('token', 32)->primary();
            $table->foreignId('session_id')->constrained('signal_sessions');
            $table->string('method', 16);
            $table->string('status', 16);
            $table->dateTime('expires_at', 6)->index();
        });

        Schema::create('signal_claims', function (Blueprint $table) {
            $table->foreignId('session_id')->primary()->constrained('signal_sessions');
            $table->char('claim_token', 32);
            $table->dateTime('expires_at', 6);
        });

        // One row, locked while places are counted or changed.
        Schema::create('signal_capacity', function (Blueprint $table) {
            $table->unsignedTinyInteger('id')->primary();
        });
        DB::table('signal_capacity')->insert(['id' => 1]);

        Schema::create('signal_messages', function (Blueprint $table) {
            $table->foreignUuid('share_id')->constrained('signal_shares');
            $table->unsignedBigInteger('position');
            $table->unsignedBigInteger('previous_position');
            $table->unsignedInteger('negotiation')->nullable();
            $table->foreignId('recipient_session_id')->constrained('signal_sessions');
            $table->string('kind', 16);
            // Bytes, so that the peer receives exactly what was sent.
            $table->binary('body');
            $table->dateTime('accepted_at', 6)->index();
            $table->primary(['share_id', 'position']);
            $table->index(['recipient_session_id', 'position']);
        });

        Schema::create('signal_message_ids', function (Blueprint $table) {
            $table->foreignId('participant_id')->constrained('signal_participants');
            $table->uuid('msg_id');
            $table->foreignId('session_id')->nullable()->constrained('signal_sessions');
            $table->dateTime('accepted_at', 6);
            $table->json('result');
            $table->primary(['participant_id', 'msg_id']);
            $table->index(['session_id', 'accepted_at']);
        });

        // These two do not refer to signal_shares, so unknown shares behave in the same way.
        Schema::create('signal_join_throttles', function (Blueprint $table) {
            $table->id();
            $table->char('share_hash', 64);
            $table->char('address_hash', 64);
            $table->unsignedInteger('consecutive_failures')->default(0);
            $table->dateTime('blocked_until', 6)->nullable();
            $table->dateTime('last_attempt_at', 6)->index();
            $table->unique(['share_hash', 'address_hash']);
        });

        Schema::create('signal_join_attempts', function (Blueprint $table) {
            $table->id();
            $table->char('share_hash', 64);
            $table->char('address_hash', 64);
            $table->dateTime('attempted_at', 6)->index();
            $table->boolean('failed');
            $table->index(['share_hash', 'address_hash', 'attempted_at'], 'signal_join_attempts_hourly_index');
            $table->index(['share_hash', 'failed', 'attempted_at'], 'signal_join_attempts_lock_index');
        });

        Schema::create('signal_events', function (Blueprint $table) {
            $table->id();
            $table->string('event', 32);
            $table->string('reason', 48)->nullable();
            $table->string('method', 16)->nullable();
            $table->char('share_hash', 64)->nullable();
            $table->dateTime('occurred_at', 6);
            $table->index(['occurred_at', 'event']);
        });
    }

    public function down(): void
    {
        foreach (array_reverse(self::TABLES) as $table) {
            Schema::dropIfExists($table);
        }
    }
};
