<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Unidade de medida do estoque de cada produto (UN, PC, KG, M...) e, em cada
 * movimentação, quem fez. Produtos que já existem ficam em UN.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $t) {
            $t->string('stock_unit', 4)->default('UN')->after('stock_min');
        });
        Schema::table('stock_movements', function (Blueprint $t) {
            $t->foreignId('created_by')->nullable()->after('production_id')->constrained('users')->nullOnDelete();
            $t->string('responsible', 120)->nullable()->after('created_by');
        });
    }

    public function down(): void
    {
        Schema::table('stock_movements', function (Blueprint $t) {
            $t->dropConstrainedForeignId('created_by');
            $t->dropColumn('responsible');
        });
        Schema::table('products', fn (Blueprint $t) => $t->dropColumn('stock_unit'));
    }
};
