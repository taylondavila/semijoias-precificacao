<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Clientes da loja: separadas dos usuários do painel e isoladas por loja (user_id = dona da loja).
        Schema::create('customers', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->string('name', 120);
            $t->string('email', 160);
            $t->string('password');
            $t->string('cpf', 14)->nullable();
            $t->string('phone', 20)->nullable();
            $t->date('birth_date')->nullable();
            $t->boolean('marketing_opt_in')->default(false);
            $t->timestamp('last_login_at')->nullable();
            $t->timestamps();
            $t->unique(['user_id', 'email']);
        });

        Schema::create('customer_addresses', function (Blueprint $t) {
            $t->id();
            $t->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $t->string('label', 40)->nullable();
            $t->string('recipient', 120)->nullable();
            $t->string('cep', 9);
            $t->string('street', 160);
            $t->string('number', 20);
            $t->string('complement', 80)->nullable();
            $t->string('district', 80);
            $t->string('city', 80);
            $t->string('state', 2);
            $t->boolean('is_default')->default(false);
            $t->timestamps();
        });

        Schema::table('orders', function (Blueprint $t) {
            $t->foreignId('customer_id')->nullable()->after('user_id')->constrained()->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('orders', fn (Blueprint $t) => $t->dropConstrainedForeignId('customer_id'));
        Schema::dropIfExists('customer_addresses');
        Schema::dropIfExists('customers');
    }
};
