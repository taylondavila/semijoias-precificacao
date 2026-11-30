<?php

namespace Database\Seeders;

use App\Models\Category;
use App\Models\Coupon;
use App\Models\Expense;
use App\Models\Product;
use App\Models\Setting;
use App\Services\ProductPricer;
use App\Services\StockService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Storage;

/**
 * Vitrine de demonstração da loja virtual (roda junto com o DatabaseSeeder,
 * já com o usuário demo logado). Fotos em database/seeders/loja.
 */
class StoreDemoSeeder extends Seeder
{
    public function run(): void
    {
        $pricer = app(ProductPricer::class);
        $stock = app(StockService::class);
        $cat = fn ($n) => Category::where('name', $n)->value('id');
        $cartao = Expense::where('name', 'Taxa do cartão')->value('id');

        $s = Setting::current();
        $s->update(['store_enabled' => true, 'store_name' => 'Luxo Semi Joias', 'store_config' => [
            'whatsapp' => '31999998888',
            'contact_email' => 'contato@luxosemijoias.com.br',
            'instagram' => 'luxosemijoias',
            'order_prefix' => 'LUXO',
        ]]);
        Coupon::firstOrCreate(['code' => '15OFF'], ['type' => 'percentual', 'value' => 15, 'active' => true]);

        $items = [
            // nome, sku, categoria, preço cheio, promo, estoque, foto, destaque, vendidos, detalhes
            ['Colar Coração Dourado com Zircônia', 'COL-101', 'Colares', 69.90, 55.90, 12, 'colar-zirconia', true, 147, [
                'description' => "Pingente em formato de coração com zircônias brilhantes\nDesign delicado e atemporal\nIdeal para presentear\nCombina com diversos estilos e ocasiões",
                'material_finish' => 'Banho Ouro 18K', 'dimensions' => 'Corrente: 45 cm (ajustável até 50 cm). Pingente: 1,2 cm (A) x 1,2 cm (L)',
                'weight_grams' => 3.5, 'warranty' => '6 meses contra defeitos de fabricação',
            ]],
            ['Colar Coração Dourado', 'COL-102', 'Colares', 69.90, 55.90, 8, 'colar-coracao', true, 96, []],
            ['Brinco Argola Lisa Média', 'BRI-102', 'Brincos', 49.90, 42.40, 15, 'brinco-argola', true, 88, []],
            ['Pulseira Coração Elo Português', 'PUL-102', 'Pulseiras', 59.90, null, 6, 'pulseira-coracao', true, 74, []],
            ['Anel Solitário com Zircônia', 'ANE-102', 'Anéis', 79.90, 59.90, 9, 'anel-solitario', true, 69, []],
            ['Conjunto Coração Dourado', 'KIT-101', 'Kits e conjuntos', 129.90, null, 4, 'conjunto-coracao', true, 51, []],
            ['Tornozeleira Corações', 'TOR-102', 'Tornozeleiras', 54.90, 44.90, 10, 'tornozeleira-coracoes', true, 47, []],
            ['Anel Entrelaçado Dourado', 'ANE-103', 'Anéis', 69.90, 55.90, 7, 'anel-entrelacado', false, 33, []],
            ['Brinco Coração Zircônia', 'BRI-103', 'Brincos', 49.90, null, 12, 'brinco-coracao-zirconia', false, 29, []],
            ['Colar Trevo Madrepérola', 'COL-103', 'Colares', 89.90, 76.40, 5, 'colar-trevo', false, 25, []],
            ['Pulseira Trevo Dourada', 'PUL-103', 'Pulseiras', 79.90, null, 3, 'pulseira-trevo', false, 18, []],
            ['Brinco Gota Zircônia', 'BRI-104', 'Brincos', 59.90, 47.90, 0, 'brinco-gota', false, 12, ['allow_preorder' => true]],
            ['Anel Coração Vazado', 'ANE-104', 'Anéis', 69.90, null, 0, 'anel-coracao-vazado', false, 9, []],
        ];

        foreach ($items as [$name, $sku, $catName, $price, $promo, $qty, $photo, $featured, $sold, $extra]) {
            $p = Product::firstOrNew(['sku' => $sku]);
            $p->fill(array_merge([
                'name' => $name, 'category_id' => $cat($catName), 'type' => 'revenda', 'purchase_cost' => round($price * 0.32, 2),
                'pricing_method' => 'markup', 'profit_rate' => 100, 'manual_price' => $price, 'store_active' => true,
                'featured' => $featured, 'promo_price' => $promo, 'material_finish' => 'Banho Ouro 18K',
                'description' => "{$name} com banho de ouro 18K e acabamento de alta qualidade. Peça leve, confortável e hipoalergênica.",
            ], $extra))->save();
            $p->expenses()->sync(array_filter([$cartao]));
            $pricer->refresh($p->fresh(), 'Cadastro');
            $p->forceFill(['sold_count' => $sold])->saveQuietly();

            $this->photos($p, $photo);
            $current = (float) $p->fresh()->stock_qty;
            if ($qty > $current) {
                $stock->move($p->fresh(), 'entrada', $qty - $current, $p->purchase_cost, 'Estoque da loja (demo)');
            }
        }
    }

    private function photos(Product $p, string $base): void
    {
        $dir = database_path('seeders/loja');
        $files = glob("{$dir}/{$base}*.jpg") ?: [];
        sort($files);
        if (! $files || $p->photo_path) {
            return;
        }
        $disk = Storage::disk('public');
        foreach ($files as $i => $file) {
            $path = 'products/demo/'.basename($file);
            $disk->put($path, file_get_contents($file));
            if ($i === 0) {
                $p->forceFill(['photo_path' => $path])->saveQuietly();
            } else {
                $p->images()->create(['path' => $path, 'position' => $i, 'alt' => $p->name]);
            }
        }
    }
}
