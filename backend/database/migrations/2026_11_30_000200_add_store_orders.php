<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Loja virtual (pedidos): cupons, pedidos e itens. Os itens guardam o preço
 * de venda do momento; nenhum dado de custo é exposto na loja.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('coupons', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->string('code', 40);
            $t->string('type', 10); // percentual | fixo
            $t->decimal('value', 12, 2);
            $t->decimal('min_subtotal', 12, 2)->nullable();
            $t->timestamp('starts_at')->nullable();
            $t->timestamp('ends_at')->nullable();
            $t->unsignedInteger('max_uses')->nullable();
            $t->unsignedInteger('used_count')->default(0);
            $t->boolean('active')->default(true);
            $t->timestamps();
            $t->unique(['user_id', 'code']);
        });

        Schema::create('orders', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->string('number', 30)->unique();
            $t->string('access_token', 64);
            $t->string('status', 30)->default('aguardando_pagamento');
            $t->string('customer_name', 120);
            $t->string('customer_email', 160);
            $t->string('customer_cpf', 14);
            $t->string('customer_phone', 20);
            $t->boolean('marketing_opt_in')->default(false);
            $t->string('cep', 9);
            $t->string('street', 160);
            $t->string('address_number', 20);
            $t->string('complement', 80)->nullable();
            $t->string('district', 80);
            $t->string('city', 80);
            $t->string('state', 2);
            $t->string('shipping_method', 60);
            $t->string('shipping_days', 60)->nullable();
            $t->decimal('subtotal', 12, 2);
            $t->decimal('discount', 12, 2)->default(0);
            $t->string('coupon_code', 40)->nullable();
            $t->decimal('shipping_price', 12, 2)->default(0);
            $t->boolean('gift_wrap')->default(false);
            $t->decimal('gift_wrap_price', 12, 2)->default(0);
            $t->string('payment_method', 20);
            $t->decimal('payment_discount', 12, 2)->default(0);
            $t->decimal('total', 12, 2);
            $t->unsignedTinyInteger('installments')->default(1);
            $t->timestamp('expires_at')->nullable();
            $t->timestamp('paid_at')->nullable();
            $t->boolean('stock_deducted')->default(false);
            $t->string('tracking_code', 60)->nullable();
            $t->text('admin_notes')->nullable();
            $t->string('ip', 45)->nullable();
            $t->timestamps();
            $t->index(['user_id', 'status']);
        });

        Schema::create('order_items', function (Blueprint $t) {
            $t->id();
            $t->foreignId('order_id')->constrained()->cascadeOnDelete();
            $t->foreignId('product_id')->nullable()->constrained()->nullOnDelete();
            $t->string('name', 160);
            $t->string('sku', 60);
            $t->string('image', 255)->nullable();
            $t->unsignedInteger('quantity');
            $t->decimal('unit_price', 12, 2);
            $t->decimal('original_price', 12, 2)->nullable();
            $t->decimal('total', 12, 2);
            $t->boolean('preorder')->default(false);
            $t->unsignedInteger('stock_deducted_qty')->default(0);
            $t->timestamps();
            $t->index('product_id');
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement("ALTER TABLE coupons ADD CONSTRAINT coupons_value_chk CHECK (value > 0 AND (type <> 'percentual' OR value <= 100))");
            DB::statement('ALTER TABLE order_items ADD CONSTRAINT order_items_qty_chk CHECK (quantity > 0)');
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('order_items');
        Schema::dropIfExists('orders');
        Schema::dropIfExists('coupons');
    }
};
