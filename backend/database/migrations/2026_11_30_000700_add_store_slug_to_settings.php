<?php

use App\Models\Setting;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('settings', function (Blueprint $t) {
            $t->string('store_slug', 60)->nullable()->unique();
        });
        // Cada conta com loja ganha seu endereço: /loja/{store_slug}
        Setting::withoutGlobalScopes()->orderBy('id')->get()->each(fn (Setting $s) => $s->ensureSlug());
    }

    public function down(): void
    {
        Schema::table('settings', function (Blueprint $t) {
            $t->dropUnique(['store_slug']);
            $t->dropColumn('store_slug');
        });
    }
};
