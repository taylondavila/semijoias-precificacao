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
            'slug' => ['nullable', 'string', 'max:140', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/', Rule::unique('categories')->where('user_id', auth()->id())->ignore($id)],
            'store_visible' => ['sometimes', 'boolean'],
            'store_position' => ['sometimes', 'integer', 'min:0', 'max:1000'],
        ];
    }
}
