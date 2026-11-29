<?php

namespace App\Support;

use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;

/**
 * Motor de cálculo de custos e preços. Toda aritmética usa BigDecimal
 * (precisão arbitrária) para evitar erros de arredondamento.
 *
 * Markup (lucro sobre o custo):  preço = base × (1 + markup) / (1 − p)
 * Margem (lucro sobre a venda):  preço = base / (1 − margem − p)
 * base = custo + custo adicional + despesas fixas por unidade
 * p    = soma das despesas percentuais sobre a venda (fração)
 */
class Pricing
{
    public const SCALE = 10;

    public static function d(mixed $v): BigDecimal
    {
        if ($v instanceof BigDecimal) {
            return $v;
        }
        if ($v === null || $v === '') {
            return BigDecimal::zero();
        }
        if (is_float($v)) {
            $v = rtrim(rtrim(number_format($v, 10, '.', ''), '0'), '.');
        }

        return BigDecimal::of((string) $v);
    }

    public static function div(mixed $a, mixed $b): BigDecimal
    {
        $b = self::d($b);
        if ($b->isZero()) {
            throw new PricingException('Divisão por zero não permitida.');
        }

        return self::d($a)->dividedBy($b, self::SCALE, RoundingMode::HalfUp);
    }

    public static function round2(mixed $v): BigDecimal
    {
        return self::d($v)->toScale(2, RoundingMode::HalfUp);
    }

    public static function str(mixed $v, int $scale = 4): string
    {
        return (string) self::d($v)->toScale($scale, RoundingMode::HalfUp);
    }

    private static function positive(mixed $v, string $field): BigDecimal
    {
        $d = self::d($v);
        if ($d->isNegativeOrZero()) {
            throw new PricingException("{$field} deve ser maior que zero.");
        }

        return $d;
    }

    private static function nonNegative(mixed $v, string $field): BigDecimal
    {
        $d = self::d($v);
        if ($d->isNegative()) {
            throw new PricingException("{$field} não pode ser negativo.");
        }

        return $d;
    }

    // ---------- Custos de materiais ----------

    /** Custo = (custo por metro / 100) × comprimento em cm */
    public static function costPerMeter(mixed $costPerMeter, mixed $cm): BigDecimal
    {
        return self::div(self::nonNegative($costPerMeter, 'Custo por metro'), 100)
            ->multipliedBy(self::nonNegative($cm, 'Comprimento'));
    }

    /** Custo por peça = custo do pacote / quantidade de peças */
    public static function costPerPack(mixed $packCost, mixed $pieces): BigDecimal
    {
        return self::div(self::nonNegative($packCost, 'Custo do pacote'), self::positive($pieces, 'Quantidade de peças no pacote'));
    }

    public static function costPerUnit(mixed $total, mixed $qty): BigDecimal
    {
        return self::div(self::nonNegative($total, 'Custo'), self::positive($qty, 'Quantidade'));
    }

    /**
     * Custo por unidade de consumo: por cm (metro), por peça (pacote/unidade)
     * ou por unidade de medida escolhida (personalizado).
     */
    public static function materialUnitCost(array $m): BigDecimal
    {
        return match ($m['calc_type']) {
            'metro' => self::div(self::nonNegative($m['cost_per_meter'] ?? 0, 'Custo por metro'), 100),
            'pacote' => self::costPerPack($m['pack_cost'] ?? 0, $m['pack_quantity'] ?? 0),
            'unidade' => isset($m['unit_cost_input']) && $m['unit_cost_input'] !== ''
                ? self::nonNegative($m['unit_cost_input'], 'Custo unitário')
                : self::costPerUnit($m['purchase_cost'] ?? 0, $m['quantity_purchased'] ?? 0),
            'personalizado' => self::costPerUnit($m['purchase_cost'] ?? 0, $m['quantity_purchased'] ?? 0),
            default => throw new PricingException('Tipo de cálculo inválido.'),
        };
    }

    /** Custo médio ponderado após uma entrada. */
    public static function weightedAverage(mixed $qtyNow, mixed $costNow, mixed $qtyIn, mixed $costIn): BigDecimal
    {
        $qa = BigDecimal::max(self::d($qtyNow), BigDecimal::zero());
        $qe = self::positive($qtyIn, 'Quantidade da entrada');
        $ce = self::nonNegative($costIn, 'Custo da entrada');

        return self::div($qa->multipliedBy(self::d($costNow))->plus($qe->multipliedBy($ce)), $qa->plus($qe));
    }

    // ---------- Precificação ----------

    /**
     * @param  array<int, array{mode:string, value:mixed}>  $expenses
     * @return array<string, BigDecimal|bool|null>
     */
    public static function price(
        mixed $cost,
        string $method,
        mixed $rate,
        array $expenses = [],
        mixed $additionalCost = 0,
        mixed $quantity = 1,
        mixed $manualPrice = null,
    ): array {
        $materials = self::nonNegative($cost, 'Custo');
        $additional = self::nonNegative($additionalCost, 'Custo adicional');
        $qty = self::positive($quantity, 'Quantidade produzida');
        $rate = self::nonNegative($rate, 'Taxa de lucro');

        $fixed = BigDecimal::zero();
        $pct = BigDecimal::zero();
        foreach ($expenses as $e) {
            if ($e['mode'] === 'fixo') {
                $fixed = $fixed->plus(self::nonNegative($e['value'], 'Despesa fixa'));
            } else {
                $pct = $pct->plus(self::nonNegative($e['value'], 'Despesa percentual'));
            }
        }

        $base = $materials->plus($additional)->plus($fixed);
        $p = self::div($pct, 100);
        $one = BigDecimal::one();
        $hasManual = $manualPrice !== null && $manualPrice !== '';

        $calculated = null;
        if ($method === 'markup') {
            $den = $one->minus($p);
            if ($den->isNegativeOrZero()) {
                throw new PricingException('As despesas sobre a venda devem somar menos de 100%.');
            }
            $calculated = self::div($base->multipliedBy($one->plus(self::div($rate, 100))), $den);
        } elseif ($method === 'margem') {
            $den = $one->minus(self::div($rate, 100))->minus($p);
            if ($den->isNegativeOrZero()) {
                if ($base->isPositive() || ! $hasManual) {
                    throw new PricingException('Margem + despesas sobre a venda devem ser menores que 100%.');
                }
            } else {
                $calculated = self::div($base, $den);
            }
        } else {
            throw new PricingException('Método de precificação inválido.');
        }

        $unitPrice = $hasManual
            ? self::round2(self::nonNegative($manualPrice, 'Preço manual'))
            : self::round2($calculated ?? 0);
        $pctValue = $unitPrice->multipliedBy($p);
        $profit = $unitPrice->minus($base)->minus($pctValue);

        return [
            'material_cost' => $materials,
            'additional_cost' => $additional,
            'fixed_expenses' => $fixed,
            'pct_expenses' => $pct,
            'unit_cost' => $base,
            'quantity' => $qty,
            'total_cost' => $base->multipliedBy($qty),
            'calculated_price' => $calculated,
            'manual' => $hasManual,
            'unit_price' => $unitPrice,
            'total_price' => $unitPrice->multipliedBy($qty),
            'pct_expenses_value' => $pctValue,
            'unit_profit' => $profit,
            'total_profit' => $profit->multipliedBy($qty),
            'real_margin' => $unitPrice->isPositive() ? self::div($profit, $unitPrice)->multipliedBy(100) : null,
            'real_markup' => $base->isPositive() ? self::div($profit, $base)->multipliedBy(100) : null,
        ];
    }

    /** Converte o resultado em strings para JSON. */
    public static function serialize(array $r): array
    {
        $out = [];
        foreach ($r as $k => $v) {
            $out[$k] = $v instanceof BigDecimal ? self::str($v, in_array($k, ['unit_price', 'total_price'], true) ? 2 : 4) : $v;
        }

        return $out;
    }
}
