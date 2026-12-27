<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('signal_principals', function (Blueprint $table) {
            $table->dateTime('last_seen_at', 6)->nullable()->index();
        });
        Schema::table('signal_shares', function (Blueprint $table) {
            $table->dateTime('created_at', 6)->nullable()->index();
            $table->boolean('tailnet')->default(false);
            $table->unsignedTinyInteger('sas_failures')->default(0);
            $table->unsignedInteger('failed_negotiation')->nullable();
            $table->unsignedBigInteger('failed_participant_id')->nullable();
            $table->dateTime('sas_deadline', 6)->nullable();
        });
        Schema::table('signal_participants', function (Blueprint $table) {
            // Encrypted with the application key. Only shown to the approved share participants.
            $table->text('email')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('signal_participants', fn (Blueprint $table) => $table->dropColumn('email'));
        Schema::table('signal_shares', fn (Blueprint $table) => $table->dropColumn([
            'created_at', 'tailnet', 'sas_failures', 'failed_negotiation', 'failed_participant_id', 'sas_deadline',
        ]));
        Schema::table('signal_principals', fn (Blueprint $table) => $table->dropColumn('last_seen_at'));
    }
};
