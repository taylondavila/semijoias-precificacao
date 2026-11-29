<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('settings', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $t->string('store_name')->default('Minha Loja de Semi Joias');
            $t->string('logo_path')->nullable();
            $t->string('currency', 3)->default('BRL');
            $t->decimal('default_rate', 8, 4)->default(100);
            $t->string('default_method', 10)->default('markup');
            $t->decimal('default_expense_pct', 8, 4)->default(0);
            $t->decimal('expected_margin', 8, 4)->default(40);
            $t->timestamps();
        });

        Schema::create('categories', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->string('name');
            $t->string('type', 10)->default('produto'); // produto|material|ambos
            $t->timestamps();
            $t->unique(['user_id', 'name']);
        });

        Schema::create('units', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->string('name');
            $t->string('abbreviation', 10);
            $t->timestamps();
            $t->unique(['user_id', 'abbreviation']);
        });

        Schema::create('suppliers', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->string('name');
            $t->string('contact')->nullable();
            $t->string('phone', 40)->nullable();
            $t->string('email')->nullable();
            $t->text('notes')->nullable();
            $t->timestamps();
        });

        Schema::create('materials', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->string('name');
            $t->string('sku', 60);
            $t->foreignId('category_id')->nullable()->constrained()->nullOnDelete();
            $t->text('description')->nullable();
            $t->string('calc_type', 15); // metro|pacote|unidade|personalizado
            $t->foreignId('unit_id')->nullable()->constrained()->nullOnDelete();
            $t->decimal('quantity_purchased', 14, 4)->default(0);
            $t->decimal('purchase_cost', 14, 4)->default(0);
            $t->decimal('cost_per_meter', 14, 4)->nullable();
            $t->decimal('pack_quantity', 14, 4)->nullable();
            $t->decimal('pack_cost', 14, 4)->nullable();
            $t->decimal('unit_cost_input', 14, 4)->nullable();
            $t->decimal('unit_cost', 18, 8)->default(0); // por cm, por peça ou por unidade de medida
            $t->decimal('average_cost', 18, 8)->default(0);
            $t->decimal('stock_qty', 14, 4)->default(0); // em cm para "metro"
            $t->decimal('stock_min', 14, 4)->default(0);
            $t->foreignId('supplier_id')->nullable()->constrained()->nullOnDelete();
            $t->text('notes')->nullable();
            $t->string('photo_path')->nullable();
            $t->timestamps();
            $t->unique(['user_id', 'sku']);
        });

        Schema::create('products', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->string('name');
            $t->string('sku', 60);
            $t->foreignId('category_id')->nullable()->constrained()->nullOnDelete();
            $t->text('description')->nullable();
            $t->string('type', 10)->default('montado'); // montado|revenda
            $t->foreignId('supplier_id')->nullable()->constrained()->nullOnDelete();
            $t->string('photo_path')->nullable();
            $t->string('pricing_method', 10)->default('markup');
            $t->decimal('profit_rate', 8, 4)->default(100);
            $t->decimal('purchase_cost', 14, 4)->default(0); // revenda
            $t->decimal('additional_cost', 14, 4)->default(0);
            $t->decimal('manual_price', 12, 2)->nullable();
            $t->decimal('material_cost', 18, 8)->default(0);
            $t->decimal('unit_cost', 18, 8)->default(0);
            $t->decimal('sale_price', 12, 2)->default(0);
            $t->decimal('unit_profit', 14, 4)->default(0);
            $t->decimal('real_margin', 10, 4)->nullable();
            $t->string('pricing_error')->nullable();
            $t->decimal('stock_qty', 14, 4)->default(0);
            $t->decimal('stock_min', 14, 4)->default(0);
            $t->text('notes')->nullable();
            $t->timestamps();
            $t->unique(['user_id', 'sku']);
        });

        Schema::create('product_components', function (Blueprint $t) {
            $t->id();
            $t->foreignId('product_id')->constrained()->cascadeOnDelete();
            $t->foreignId('material_id')->constrained()->restrictOnDelete();
            $t->decimal('quantity', 14, 4);
            $t->timestamps();
        });

        Schema::create('expenses', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->string('name');
            $t->string('type', 30); // embalagem|mao_de_obra|taxa_cartao|taxa_marketplace|impostos|frete_compra|perdas|outra
            $t->string('mode', 20); // fixo|percentual_venda
            $t->decimal('value', 14, 4);
            $t->boolean('is_default')->default(false);
            $t->timestamps();
        });

        Schema::create('expense_product', function (Blueprint $t) {
            $t->foreignId('expense_id')->constrained()->cascadeOnDelete();
            $t->foreignId('product_id')->constrained()->cascadeOnDelete();
            $t->primary(['expense_id', 'product_id']);
        });

        Schema::create('productions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->foreignId('product_id')->constrained()->cascadeOnDelete();
            $t->decimal('quantity', 14, 4);
            $t->decimal('unit_cost', 18, 8);
            $t->decimal('total_cost', 18, 8);
            $t->text('notes')->nullable();
            $t->timestamps();
        });

        Schema::create('stock_movements', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->morphs('item'); // material|product
            $t->string('type', 15); // entrada|saida|producao|perda|ajuste
            $t->decimal('quantity', 14, 4); // com sinal
            $t->decimal('unit_cost', 18, 8)->default(0);
            $t->decimal('balance_after', 14, 4);
            $t->foreignId('production_id')->nullable()->constrained()->nullOnDelete();
            $t->text('notes')->nullable();
            $t->timestamps();
            $t->index(['user_id', 'created_at']);
        });

        Schema::create('price_histories', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->morphs('item');
            $t->decimal('old_cost', 18, 8)->nullable();
            $t->decimal('new_cost', 18, 8)->nullable();
            $t->decimal('old_price', 12, 2)->nullable();
            $t->decimal('new_price', 12, 2)->nullable();
            $t->string('reason')->nullable();
            $t->timestamps();
            $t->index(['user_id', 'created_at']);
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement("ALTER TABLE materials ADD CONSTRAINT materials_calc_type_chk CHECK (calc_type IN ('metro','pacote','unidade','personalizado'))");
            DB::statement('ALTER TABLE materials ADD CONSTRAINT materials_nonneg_chk CHECK (purchase_cost >= 0 AND quantity_purchased >= 0 AND unit_cost >= 0 AND stock_min >= 0)');
            DB::statement('ALTER TABLE materials ADD CONSTRAINT materials_pack_chk CHECK (pack_quantity IS NULL OR pack_quantity > 0)');
            DB::statement("ALTER TABLE products ADD CONSTRAINT products_method_chk CHECK (pricing_method IN ('markup','margem'))");
            DB::statement('ALTER TABLE products ADD CONSTRAINT products_nonneg_chk CHECK (profit_rate >= 0 AND purchase_cost >= 0 AND additional_cost >= 0 AND (manual_price IS NULL OR manual_price >= 0))');
            DB::statement('ALTER TABLE product_components ADD CONSTRAINT components_qty_chk CHECK (quantity > 0)');
            DB::statement("ALTER TABLE expenses ADD CONSTRAINT expenses_mode_chk CHECK (mode IN ('fixo','percentual_venda') AND value >= 0)");
        }
    }

    public function down(): void
    {
        foreach (['price_histories', 'stock_movements', 'productions', 'expense_product', 'expenses', 'product_components', 'products', 'materials', 'suppliers', 'units', 'categories', 'settings'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
