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
}
