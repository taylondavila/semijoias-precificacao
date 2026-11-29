<?php

namespace App\Http\Controllers\Api;

use App\Models\Category;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class CategoryController extends CrudController
{
    protected string $model = Category::class;

    protected function rules(Request $request, ?int $id = null): array
    {
        return [
            'name' => ['required', 'string', 'max:80', Rule::unique('categories')->where('user_id', auth()->id())->ignore($id)],
            'type' => ['required', Rule::in(['produto', 'material', 'ambos'])],
        ];
    }
}
