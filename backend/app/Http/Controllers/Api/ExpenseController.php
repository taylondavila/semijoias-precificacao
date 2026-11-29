<?php

namespace App\Http\Controllers\Api;

use App\Models\Expense;
use App\Services\ProductPricer;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ExpenseController extends CrudController
{
    protected string $model = Expense::class;

    protected function rules(Request $request, ?int $id = null): array
    {
        return [
            'name' => ['required', 'string', 'max:80'],
            'type' => ['required', Rule::in(Expense::TYPES)],
            'mode' => ['required', Rule::in(['fixo', 'percentual_venda'])],
            'value' => ['required', 'numeric', 'min:0', $request->input('mode') === 'percentual_venda' ? 'lt:100' : 'max:999999'],
            'is_default' => ['boolean'],
        ];
    }

    public function update(Request $request, int $id)
    {
        $expense = parent::update($request, $id);
        $pricer = app(ProductPricer::class);
        foreach ($expense->products as $p) {
            $pricer->refresh($p, "Despesa {$expense->name} alterada");
        }

        return $expense;
    }

    public function destroy(int $id)
    {
        $expense = Expense::findOrFail($id);
        $products = $expense->products()->get();
        $expense->delete();
        $pricer = app(ProductPricer::class);
        foreach ($products as $p) {
            $pricer->refresh($p->fresh(), "Despesa {$expense->name} removida");
        }

        return response()->noContent();
    }
}
