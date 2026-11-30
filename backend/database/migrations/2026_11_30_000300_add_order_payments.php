<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Dados do pagamento online (Mercado Pago). Nenhum dado de cartão é guardado. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $t) {
            $t->string('payment_provider', 20)->nullable();
            $t->string('payment_id', 60)->nullable();
            $t->string('payment_status', 40)->nullable();
            $t->string('payment_status_detail', 80)->nullable();
            $t->json('payment_data')->nullable();
            $t->unsignedSmallInteger('payment_attempts')->default(0);
            $t->index(['payment_provider', 'payment_id']);
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $t) {
            $t->dropIndex(['payment_provider', 'payment_id']);
            $t->dropColumn(['payment_provider', 'payment_id', 'payment_status', 'payment_status_detail', 'payment_data', 'payment_attempts']);
        });
    }
};
