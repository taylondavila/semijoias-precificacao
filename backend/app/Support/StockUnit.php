<?php

namespace App\Support;

use Brick\Math\BigDecimal;
use Illuminate\Validation\ValidationException;

/**
 * Unidades de medida do estoque dos produtos. As de peso, comprimento e volume
 * aceitam frações (até 3 casas); as de contagem só aceitam números inteiros.
 */
class StockUnit
{
    public const UNITS = [
        'UN' => 'Unidade', 'PC' => 'Peça', 'PAR' => 'Par', 'PCT' => 'Pacote', 'CX' => 'Caixa', 'DZ' => 'Dúzia',
        'KG' => 'Quilograma', 'G' => 'Grama', 'M' => 'Metro', 'CM' => 'Centímetro', 'L' => 'Litro', 'ML' => 'Mililitro',
    ];

    public const FRACTIONAL = ['KG', 'G', 'M', 'CM', 'L', 'ML'];

    /** Casas decimais aceitas nas unidades fracionadas (o banco guarda 4; 3 cobre g em kg e ml em l). */
    public const DECIMALS = 3;

    public const DEFAULT = 'UN';

    public static function codes(): array
    {
        return array_keys(self::UNITS);
    }

    public static function allowsDecimals(?string $unit): bool
    {
        return in_array($unit ?? self::DEFAULT, self::FRACTIONAL, true);
    }

    /** Problema da quantidade para a unidade, ou null se estiver tudo certo. Nunca arredonda. */
    public static function problem(?string $unit, mixed $quantity): ?string
    {
        $unit ??= self::DEFAULT;
        $q = Pricing::d($quantity)->strippedOfTrailingZeros();
        if (! self::allowsDecimals($unit)) {
            return $q->getScale() > 0 ? "Este produto é controlado em {$unit} (".mb_strtolower(self::UNITS[$unit] ?? $unit).'): use quantidades inteiras.' : null;
        }

        return $q->getScale() > self::DECIMALS ? 'Use no máximo '.self::DECIMALS." casas decimais para {$unit}." : null;
    }

    public static function check(?string $unit, mixed $quantity, string $field = 'quantity'): BigDecimal
    {
        if ($msg = self::problem($unit, $quantity)) {
            throw ValidationException::withMessages([$field => $msg]);
        }

        return Pricing::d($quantity);
    }
}
