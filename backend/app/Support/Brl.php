<?php

namespace App\Support;

final class Brl
{
    public static function format(mixed $v): string
    {
        return 'R$ '.number_format((float) $v, 2, ',', '.');
    }
}
