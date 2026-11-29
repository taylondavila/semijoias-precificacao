<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Expense;
use App\Support\Pricing;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Calculadora de precificação (o app calcula ao vivo; aqui é a versão oficial). */
class PricingController extends Controller
{
    public function calculate(Request $request)
    {
        $data = $request->validate([
            'cost' => ['required', 'numeric', 'min:0'],
            'additional_cost' => ['nullable', 'numeric', 'min:0'],
            'quantity' => ['nullable', 'numeric', 'gt:0'],
            'method' => ['required', Rule::in(['markup', 'margem'])],
            'rate' => ['required', 'numeric', 'min:0'],
            'manual_price' => ['nullable', 'numeric', 'min:0'],
            'expense_ids' => ['nullable', 'array'],
            'expense_ids.*' => [Owned::exists('expenses')],
            'expenses' => ['nullable', 'array'],
            'expenses.*.mode' => ['required', Rule::in(['fixo', 'percentual_venda'])],
            'expenses.*.value' => ['required', 'numeric', 'min:0'],
        ]);
        $expenses = array_merge(
            Expense::whereIn('id', $data['expense_ids'] ?? [])->get()->map(fn ($e) => ['mode' => $e->mode, 'value' => $e->value])->all(),
            $data['expenses'] ?? [],
        );

        return Pricing::serialize(Pricing::price(
            $data['cost'], $data['method'], $data['rate'], $expenses,
            $data['additional_cost'] ?? 0, $data['quantity'] ?? 1, $data['manual_price'] ?? null,
        ));
    }
}
