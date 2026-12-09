<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('settings', function (Blueprint $t) {
            // Id do domínio próprio na Cloudflare for SaaS (quando a integração está ligada)
            $t->string('custom_domain_cf_id', 64)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('settings', fn (Blueprint $t) => $t->dropColumn('custom_domain_cf_id'));
    }
};
