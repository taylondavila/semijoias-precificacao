<?php

namespace App\Services;

use App\Models\Category;
use App\Models\FinanceCategory;
use App\Models\Setting;
use App\Models\Unit;
use App\Models\User;

/** Cria configurações, categorias e unidades padrão para um novo usuário. */
class AccountSetup
{
    public function run(User $user): void
    {
        Setting::firstOrCreate(['user_id' => $user->id]);
        foreach (Category::DEFAULTS as $i => [$name, $type]) {
            Category::withoutGlobalScopes()->firstOrCreate(['user_id' => $user->id, 'name' => $name], ['type' => $type, 'store_position' => ($i + 1) * 10]);
        }
        FinanceCategory::seedDefaults($user->id);
        foreach (Unit::DEFAULTS as [$name, $abbr]) {
            Unit::withoutGlobalScopes()->firstOrCreate(['user_id' => $user->id, 'abbreviation' => $abbr], ['name' => $name]);
        }
    }
}
