<?php

namespace App\Http\Controllers\Api;

use App\Models\Unit;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class UnitController extends CrudController
{
    protected string $model = Unit::class;

    protected function rules(Request $request, ?int $id = null): array
    {
        return [
            'name' => ['required', 'string', 'max:60'],
            'abbreviation' => ['required', 'string', 'max:10', Rule::unique('units')->where('user_id', auth()->id())->ignore($id)],
        ];
    }
}
