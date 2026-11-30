<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Loja virtual (catálogo): campos públicos de produto e categoria, galeria
 * de imagens e configurações da loja. Custos e margens continuam só no painel.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('settings', function (Blueprint $t) {
            $t->boolean('store_enabled')->default(false);
            $t->json('store_config')->nullable();
        });

        Schema::table('categories', function (Blueprint $t) {
            $t->string('slug', 140)->nullable();
            $t->boolean('store_visible')->default(true);
            $t->integer('store_position')->default(0);
            $t->unique(['user_id', 'slug']);
        });

        Schema::table('products', function (Blueprint $t) {
            $t->string('slug', 160)->nullable();
            $t->boolean('store_active')->default(false);
            $t->boolean('featured')->default(false);
            $t->timestamp('published_at')->nullable();
            $t->decimal('promo_price', 12, 2)->nullable();
            $t->timestamp('promo_starts_at')->nullable();
            $t->timestamp('promo_ends_at')->nullable();
            $t->string('material_finish', 200)->nullable();
            $t->string('dimensions', 200)->nullable();
            $t->decimal('weight_grams', 10, 2)->nullable();
            $t->string('warranty', 255)->nullable();
            $t->boolean('allow_preorder')->default(false);
            $t->unsignedInteger('sold_count')->default(0);
            $t->string('seo_title', 160)->nullable();
            $t->string('seo_description', 320)->nullable();
            $t->unique(['user_id', 'slug']);
            $t->index(['user_id', 'store_active']);
        });

        Schema::create('product_images', function (Blueprint $t) {
            $t->id();
            $t->foreignId('product_id')->constrained()->cascadeOnDelete();
            $t->string('path');
            $t->string('alt', 200)->nullable();
            $t->unsignedSmallInteger('position')->default(0);
            $t->timestamps();
        });

        // Slugs e ordem padrão para o que já existe (contas criadas antes da loja).
        foreach (DB::table('categories')->orderBy('id')->get(['id', 'user_id', 'name']) as $c) {
            $base = \Illuminate\Support\Str::slug($c->name) ?: 'categoria';
            $slug = $base;
            $n = 2;
            while (DB::table('categories')->where('user_id', $c->user_id)->where('slug', $slug)->exists()) {
                $slug = $base.'-'.$n++;
            }
            $pos = array_search($c->name, array_column(\App\Models\Category::DEFAULTS, 0), true);
            DB::table('categories')->where('id', $c->id)->update(['slug' => $slug, 'store_position' => $pos === false ? 500 : ($pos + 1) * 10]);
        }
        foreach (DB::table('products')->orderBy('id')->get(['id', 'user_id', 'name']) as $p) {
            $base = \Illuminate\Support\Str::limit(\Illuminate\Support\Str::slug($p->name) ?: 'produto', 120, '');
            $slug = $base;
            $n = 2;
            while (DB::table('products')->where('user_id', $p->user_id)->where('slug', $slug)->exists()) {
                $slug = $base.'-'.$n++;
            }
            DB::table('products')->where('id', $p->id)->update(['slug' => $slug]);
        }

        if (DB::getDriverName() === 'pgsql') {
            DB::statement('ALTER TABLE products ADD CONSTRAINT products_promo_chk CHECK (promo_price IS NULL OR promo_price > 0)');
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('product_images');
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('ALTER TABLE products DROP CONSTRAINT IF EXISTS products_promo_chk');
        }
        Schema::table('products', function (Blueprint $t) {
            $t->dropUnique(['user_id', 'slug']);
            $t->dropIndex(['user_id', 'store_active']);
            $t->dropColumn(['slug', 'store_active', 'featured', 'published_at', 'promo_price', 'promo_starts_at', 'promo_ends_at',
                'material_finish', 'dimensions', 'weight_grams', 'warranty', 'allow_preorder', 'sold_count', 'seo_title', 'seo_description']);
        });
        Schema::table('categories', function (Blueprint $t) {
            $t->dropUnique(['user_id', 'slug']);
            $t->dropColumn(['slug', 'store_visible', 'store_position']);
        });
        Schema::table('settings', function (Blueprint $t) {
            $t->dropColumn(['store_enabled', 'store_config']);
        });
    }
};
