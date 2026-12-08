<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Peças montadas produzidas na hora da venda presencial (os materiais saíram do estoque). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sale_items', function (Blueprint $t) {
            $t->unsignedInteger('produced_qty')->default(0)->after('stock_deducted_qty');
        });
    }

    public function down(): void
    {
        Schema::table('sale_items', function (Blueprint $t) {
            $t->dropColumn('produced_qty');
        });
    }
};
