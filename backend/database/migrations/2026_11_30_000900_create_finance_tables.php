<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Financeiro: categorias e lançamentos (contas a pagar e a receber).
 * Pedidos pagos da loja viram receitas automaticamente (order_id).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('finance_categories', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->string('name', 60);
            $t->string('kind', 10); // receita | despesa
            $t->string('color', 7)->nullable();
            $t->timestamps();
            $t->unique(['user_id', 'kind', 'name']);
        });

        Schema::create('finance_entries', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->string('kind', 10); // receita | despesa
            $t->string('description', 160);
            $t->foreignId('category_id')->nullable()->constrained('finance_categories')->nullOnDelete();
            $t->decimal('amount', 12, 2);
            $t->date('due_date');
            $t->date('paid_at')->nullable(); // vazio = em aberto
            $t->string('payment_method', 30)->nullable();
            $t->string('contact', 120)->nullable(); // cliente ou fornecedor
            $t->text('notes')->nullable();
            $t->uuid('series_id')->nullable(); // lançamentos repetidos (parcelas/mensais)
            $t->unsignedSmallInteger('installment')->nullable();
            $t->unsignedSmallInteger('installments')->nullable();
            $t->foreignId('order_id')->nullable()->unique()->constrained()->nullOnDelete();
            $t->string('source', 20)->default('manual'); // manual | pedido | estoque
            $t->timestamps();
            $t->index(['user_id', 'due_date']);
            $t->index(['user_id', 'paid_at']);
            $t->index('series_id');
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement("ALTER TABLE finance_entries ADD CONSTRAINT finance_entries_chk CHECK (amount > 0 AND kind IN ('receita', 'despesa'))");
            DB::statement("ALTER TABLE finance_categories ADD CONSTRAINT finance_categories_kind_chk CHECK (kind IN ('receita', 'despesa'))");
        }

        // Categorias padrão para as contas que já existem.
        $now = now();
        foreach (DB::table('users')->pluck('id') as $uid) {
            DB::table('finance_categories')->insertOrIgnore(array_map(fn ($c) => [
                'user_id' => $uid, 'name' => $c[0], 'kind' => $c[1], 'created_at' => $now, 'updated_at' => $now,
            ], \App\Models\FinanceCategory::DEFAULTS));
        }

        // Pedidos já pagos entram como receitas recebidas.
        $paid = ['pago', 'em_separacao', 'enviado', 'entregue'];
        foreach (DB::table('orders')->whereIn('status', $paid)->orderBy('id')->cursor() as $o) {
            $cat = DB::table('finance_categories')->where(['user_id' => $o->user_id, 'kind' => 'receita', 'name' => 'Vendas da loja'])->value('id')
                ?? DB::table('finance_categories')->insertGetId(['user_id' => $o->user_id, 'kind' => 'receita', 'name' => 'Vendas da loja', 'created_at' => $now, 'updated_at' => $now]);
            $day = substr((string) ($o->paid_at ?? $o->created_at), 0, 10);
            DB::table('finance_entries')->insert([
                'user_id' => $o->user_id, 'kind' => 'receita', 'description' => "Pedido {$o->number} · {$o->customer_name}",
                'category_id' => $cat, 'amount' => $o->total, 'due_date' => $day, 'paid_at' => $day,
                'payment_method' => $o->payment_method, 'contact' => $o->customer_name, 'order_id' => $o->id, 'source' => 'pedido',
                'created_at' => $now, 'updated_at' => $now,
            ]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('finance_entries');
        Schema::dropIfExists('finance_categories');
    }
};
