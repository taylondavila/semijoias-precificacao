<?php

namespace App\Http\Controllers\Api;

use Illuminate\Validation\Rule;

/** Regras de validação compartilhadas. */
final class Owned
{
    public static function exists(string $table): \Illuminate\Validation\Rules\Exists
    {
        return Rule::exists($table, 'id')->where('user_id', auth()->id());
    }

    /** Campos numéricos enviados vazios viram 0 (colunas NOT NULL). */
    public static function zeroIfNull(array $data, array $fields): array
    {
        foreach ($fields as $f) {
            if (array_key_exists($f, $data) && $data[$f] === null) {
                $data[$f] = 0;
            }
        }

        return $data;
    }
}
