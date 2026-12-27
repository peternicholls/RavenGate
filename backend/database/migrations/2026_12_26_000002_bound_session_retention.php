<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sessions', function (Blueprint $table) {
            $table->unsignedBigInteger('purge_at')->nullable()->index();
        });

        // Existing sessions have no separate authentication deadline. Give
        // them a bounded transition without reading the encrypted payloads.
        DB::table('sessions')->whereNull('purge_at')->update(['purge_at' => time() + 900]);
    }

    public function down(): void
    {
        Schema::table('sessions', function (Blueprint $table) {
            $table->dropIndex(['purge_at']);
            $table->dropColumn('purge_at');
        });
    }
};
