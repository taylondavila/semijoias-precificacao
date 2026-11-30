<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('settings', function (Blueprint $t) {
            // Domínio próprio da loja (ex.: www.lojadela.com.br). Só vira o endereço oficial depois de verificado.
            $t->string('custom_domain', 190)->nullable()->unique();
            $t->string('custom_domain_token', 40)->nullable();
            $t->timestamp('custom_domain_verified_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('settings', function (Blueprint $t) {
            $t->dropUnique(['custom_domain']);
            $t->dropColumn(['custom_domain', 'custom_domain_token', 'custom_domain_verified_at']);
        });
    }
};
