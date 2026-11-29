<?php

namespace Tests\Unit;

use App\Support\Pricing;
use App\Support\PricingException;
use PHPUnit\Framework\TestCase;

class PricingTest extends TestCase
{
    private function s($v, int $scale = 2): string
    {
        return Pricing::str($v, $scale);
    }

    public function test_custo_por_metro(): void
    {
        $this->assertSame('8.10', $this->s(Pricing::costPerMeter('18.00', 45)));
    }

    public function test_custo_por_pacote(): void
    {
        $this->assertSame('1.80', $this->s(Pricing::costPerPack('9.00', 5)));
    }

    public function test_pacote_com_zero_pecas_nao_divide(): void
    {
        $this->expectException(PricingException::class);
        Pricing::costPerPack(9, 0);
    }

    public function test_material_unit_cost_por_tipo(): void
    {
        $this->assertSame('0.18', $this->s(Pricing::materialUnitCost(['calc_type' => 'metro', 'cost_per_meter' => '18'])));
        $this->assertSame('1.80', $this->s(Pricing::materialUnitCost(['calc_type' => 'pacote', 'pack_cost' => '9', 'pack_quantity' => 5])));
        $this->assertSame('2.50', $this->s(Pricing::materialUnitCost(['calc_type' => 'unidade', 'unit_cost_input' => '2.5'])));
        $this->assertSame('2.50', $this->s(Pricing::materialUnitCost(['calc_type' => 'unidade', 'purchase_cost' => '10', 'quantity_purchased' => 4])));
        $this->assertSame('2.50', $this->s(Pricing::materialUnitCost(['calc_type' => 'personalizado', 'purchase_cost' => '30', 'quantity_purchased' => 12])));
    }

    public function test_markup_e_margem_nao_se_confundem(): void
    {
        $mk = Pricing::price(20, 'markup', 100);
        $mg = Pricing::price(20, 'margem', 50);
        $this->assertSame('40.00', $this->s($mk['unit_price']));
        $this->assertSame('40.00', $this->s($mg['unit_price']));
        $this->assertSame('50.00', $this->s($mk['real_margin']));
        $this->assertSame('100.00', $this->s($mg['real_markup']));
        // markup 50% ≠ margem 50%
        $this->assertSame('30.00', $this->s(Pricing::price(20, 'markup', 50)['unit_price']));
    }

    public function test_despesas_percentuais_no_divisor(): void
    {
        $r = Pricing::price(20, 'margem', 30, [['mode' => 'percentual_venda', 'value' => 5], ['mode' => 'percentual_venda', 'value' => 15]]);
        $this->assertSame('40.00', $this->s($r['unit_price']));
        $this->assertSame('12.00', $this->s($r['unit_profit']));
        $this->assertSame('30.00', $this->s($r['real_margin']));

        $r = Pricing::price(20, 'markup', 100, [['mode' => 'percentual_venda', 'value' => 20]]);
        $this->assertSame('50.00', $this->s($r['unit_price']));
        $this->assertSame('20.00', $this->s($r['unit_profit']));
    }

    public function test_despesas_fixas_e_quantidade(): void
    {
        $r = Pricing::price('13.90', 'markup', 100, [['mode' => 'fixo', 'value' => '1.50']], 1, 10);
        $this->assertSame('16.40', $this->s($r['unit_cost']));
        $this->assertSame('32.80', $this->s($r['unit_price']));
        $this->assertSame('164.00', $this->s($r['total_cost']));
        $this->assertSame('328.00', $this->s($r['total_price']));
        $this->assertSame('164.00', $this->s($r['total_profit']));
    }

    public function test_margem_100_bloqueada(): void
    {
        $this->expectException(PricingException::class);
        Pricing::price(20, 'margem', 100);
    }

    public function test_margem_mais_despesas_100_bloqueada(): void
    {
        $this->expectException(PricingException::class);
        Pricing::price(20, 'margem', 80, [['mode' => 'percentual_venda', 'value' => 20]]);
    }

    public function test_quantidade_zero_bloqueada(): void
    {
        $this->expectException(PricingException::class);
        Pricing::price(20, 'markup', 100, [], 0, 0);
    }

    public function test_preco_manual(): void
    {
        $r = Pricing::price(20, 'markup', 100, [], 0, 1, '35');
        $this->assertTrue($r['manual']);
        $this->assertSame('35.00', $this->s($r['unit_price']));
        $this->assertSame('15.00', $this->s($r['unit_profit']));
    }

    public function test_custo_zero_sem_divisao_por_zero(): void
    {
        $r = Pricing::price(0, 'markup', 100);
        $this->assertSame('0.00', $this->s($r['unit_price']));
        $this->assertNull($r['real_margin']);
        $this->assertNull($r['real_markup']);
    }

    public function test_arredondamento(): void
    {
        $this->assertSame('0.30', $this->s(Pricing::price('0.1', 'markup', 0, [], '0.2')['unit_price']));
        $this->assertSame('15.38', $this->s(Pricing::price(10, 'margem', 35)['unit_price']));
        $this->assertSame('3.00', $this->s(Pricing::weightedAverage(10, 2, 10, 4)));
    }
}
