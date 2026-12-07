<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Vendas presenciais (feiras, revendedoras, em mãos): baixam o estoque e
 * viram receitas no Financeiro (finance_entries.sale_id).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sales', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->unsignedInteger('number'); // sequencial por conta
            $t->date('sold_at');
            $t->string('status', 12)->default('concluida'); // concluida | cancelada
            $t->string('customer_name', 120)->nullable();
            $t->string('customer_phone', 20)->nullable();
            $t->string('place', 80)->nullable(); // onde vendeu: feira, ateliê, revendedora...
            $t->decimal('subtotal', 12, 2);
            $t->decimal('discount', 12, 2)->default(0);
            $t->decimal('total', 12, 2);
            $t->decimal('cost_total', 14, 4)->default(0); // custo das peças no momento da venda
            $t->string('payment_method', 30);
            $t->string('payment_status', 12); // recebido | a_receber
            $t->unsignedSmallInteger('installments')->default(1);
            $t->text('notes')->nullable();
            $t->timestamp('cancelled_at')->nullable();
            $t->timestamps();
            $t->unique(['user_id', 'number']);
            $t->index(['user_id', 'sold_at']);
        });

        Schema::create('sale_items', function (Blueprint $t) {
            $t->id();
            $t->foreignId('sale_id')->constrained()->cascadeOnDelete();
            $t->foreignId('product_id')->nullable()->constrained()->nullOnDelete();
            $t->string('name', 160);
            $t->string('sku', 60)->nullable();
            $t->unsignedInteger('quantity');
            $t->decimal('unit_price', 12, 2);
            $t->decimal('unit_cost', 14, 4)->default(0);
            $t->decimal('total', 12, 2);
            $t->unsignedInteger('stock_deducted_qty')->default(0);
            $t->timestamps();
        });

        Schema::table('finance_entries', function (Blueprint $t) {
            $t->foreignId('sale_id')->nullable()->after('order_id')->constrained()->cascadeOnDelete();
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement("ALTER TABLE sales ADD CONSTRAINT sales_chk CHECK (total >= 0 AND discount >= 0 AND status IN ('concluida', 'cancelada'))");
        }
    }

    public function down(): void
    {
        Schema::table('finance_entries', function (Blueprint $t) {
            $t->dropConstrainedForeignId('sale_id');
        });
        Schema::dropIfExists('sale_items');
        Schema::dropIfExists('sales');
    }
};
