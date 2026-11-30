<?php

namespace Database\Seeders;

use App\Models\Category;
use App\Models\Expense;
use App\Models\Material;
use App\Models\Product;
use App\Models\User;
use App\Services\AccountSetup;
use App\Services\ProductPricer;
use App\Services\StockService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Auth;

/** Dados de demonstração: php artisan db:seed  (login demo@semijoias.app / demo12345) */
class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $user = User::firstOrCreate(['email' => 'demo@semijoias.app'], ['name' => 'Loja Demo', 'password' => 'demo12345']);
        Auth::setUser($user);
        app(AccountSetup::class)->run($user);
        $stock = app(StockService::class);
        $pricer = app(ProductPricer::class);
        $cat = fn ($n) => Category::where('name', $n)->value('id');

        $mat = function (array $a, $qtyStock = null) use ($stock) {
            $m = Material::firstOrNew(['sku' => $a['sku']]);
            $isNew = ! $m->exists;
            $m->fill($a)->save();
            if ($isNew) {
                $m->average_cost = 0;
                $m->saveQuietly();
                $stock->move($m, 'entrada', $qtyStock ?? $m->purchasedInConsumptionUnits(), $m->unit_cost, 'Estoque inicial');
            }

            return $m;
        };

        $corrente = $mat(['name' => 'Corrente veneziana dourada', 'sku' => 'COR-001', 'category_id' => $cat('Correntes'), 'calc_type' => 'metro', 'cost_per_meter' => 18, 'quantity_purchased' => 10, 'stock_min' => 200]);
        $elo = $mat(['name' => 'Corrente elo português', 'sku' => 'COR-002', 'category_id' => $cat('Correntes'), 'calc_type' => 'metro', 'cost_per_meter' => 24, 'quantity_purchased' => 5, 'stock_min' => 100]);
        $pingente = $mat(['name' => 'Pingente coração', 'sku' => 'PIN-001', 'category_id' => $cat('Pingentes'), 'calc_type' => 'unidade', 'unit_cost_input' => 2.5, 'quantity_purchased' => 30, 'stock_min' => 5]);
        $fecho = $mat(['name' => 'Fecho lagosta', 'sku' => 'FEC-001', 'category_id' => $cat('Componentes e materiais'), 'calc_type' => 'pacote', 'pack_quantity' => 5, 'pack_cost' => 9, 'quantity_purchased' => 6, 'stock_min' => 10]);
        $argola = $mat(['name' => 'Argola de junção (pct 50)', 'sku' => 'ARG-001', 'category_id' => $cat('Componentes e materiais'), 'calc_type' => 'pacote', 'pack_quantity' => 50, 'pack_cost' => 6, 'quantity_purchased' => 2]);
        $tarraxa = $mat(['name' => 'Brinco base com tarraxa (par)', 'sku' => 'BRI-001', 'category_id' => $cat('Componentes e materiais'), 'calc_type' => 'unidade', 'unit_cost_input' => 3.2, 'quantity_purchased' => 20, 'stock_min' => 4]);
        $zirconia = $mat(['name' => 'Zircônia 4mm', 'sku' => 'ZIR-001', 'category_id' => $cat('Componentes e materiais'), 'calc_type' => 'pacote', 'pack_quantity' => 100, 'pack_cost' => 35, 'quantity_purchased' => 1]);
        $embalagem = $mat(['name' => 'Saquinho de veludo', 'sku' => 'EMB-001', 'category_id' => $cat('Embalagens'), 'calc_type' => 'unidade', 'purchase_cost' => 45, 'quantity_purchased' => 30, 'stock_min' => 10]);

        $cartao = Expense::firstOrCreate(['name' => 'Taxa do cartão'], ['type' => 'taxa_cartao', 'mode' => 'percentual_venda', 'value' => 4.99, 'is_default' => true]);
        $simples = Expense::firstOrCreate(['name' => 'Impostos (Simples)'], ['type' => 'impostos', 'mode' => 'percentual_venda', 'value' => 6, 'is_default' => true]);
        $mao = Expense::firstOrCreate(['name' => 'Mão de obra'], ['type' => 'mao_de_obra', 'mode' => 'fixo', 'value' => 3, 'is_default' => false]);
        Expense::firstOrCreate(['name' => 'Marketplace'], ['type' => 'taxa_marketplace', 'mode' => 'percentual_venda', 'value' => 16, 'is_default' => false]);

        $prod = function (array $a, array $components, array $expenses) use ($pricer) {
            $p = Product::firstOrNew(['sku' => $a['sku']]);
            $p->fill($a)->save();
            $p->components()->delete();
            foreach ($components as [$m, $q]) {
                $p->components()->create(['material_id' => $m->id, 'quantity' => $q]);
            }
            $p->expenses()->sync(collect($expenses)->pluck('id'));
            $pricer->refresh($p->fresh(), 'Cadastro');

            return $p;
        };

        $colar = $prod(['name' => 'Colar Dourado com Pingente', 'sku' => 'COL-001', 'category_id' => $cat('Colares'), 'type' => 'montado', 'pricing_method' => 'markup', 'profit_rate' => 150, 'stock_min' => 2],
            [[$corrente, 45], [$pingente, 1], [$fecho, 1], [$embalagem, 1]], [$cartao, $simples]);
        $pulseira = $prod(['name' => 'Pulseira Elo Português', 'sku' => 'PUL-001', 'category_id' => $cat('Pulseiras'), 'type' => 'montado', 'pricing_method' => 'margem', 'profit_rate' => 55],
            [[$elo, 19], [$fecho, 1], [$argola, 2], [$embalagem, 1]], [$cartao, $simples, $mao]);
        $brinco = $prod(['name' => 'Brinco Ponto de Luz', 'sku' => 'BRI-101', 'category_id' => $cat('Brincos'), 'type' => 'montado', 'pricing_method' => 'margem', 'profit_rate' => 60],
            [[$tarraxa, 1], [$zirconia, 2], [$embalagem, 1]], [$cartao, $simples]);
        $prod(['name' => 'Tornozeleira Veneziana', 'sku' => 'TOR-001', 'category_id' => $cat('Tornozeleiras'), 'type' => 'montado', 'pricing_method' => 'markup', 'profit_rate' => 90],
            [[$corrente, 25], [$fecho, 1], [$argola, 2]], [$cartao]);
        $prod(['name' => 'Anel Solitário (revenda)', 'sku' => 'ANE-001', 'category_id' => $cat('Anéis'), 'type' => 'revenda', 'purchase_cost' => 12, 'pricing_method' => 'markup', 'profit_rate' => 120],
            [], [$cartao, $simples]);

        if ($colar->fresh()->productions()->doesntExist()) {
            $stock->produce($colar->fresh(), 5, false, 'Lote inicial');
            $stock->produce($pulseira->fresh(), 3, false, 'Lote inicial');
            $stock->produce($brinco->fresh(), 6, false, 'Lote inicial');
        }

        $this->call(StoreDemoSeeder::class);
    }
}
