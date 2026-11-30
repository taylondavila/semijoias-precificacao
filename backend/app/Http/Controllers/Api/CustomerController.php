<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\Order;
use Illuminate\Http\Request;

/** Clientes cadastradas na loja virtual (painel, só leitura). */
class CustomerController extends Controller
{
    public function index(Request $request)
    {
        $paid = Order::PAID;
        $q = Customer::query()
            ->withCount('orders')
            ->withSum(['orders as total_spent' => fn ($o) => $o->whereIn('status', $paid)], 'total')
            ->withMax('orders as last_order_at', 'created_at')
            ->latest('id');
        if ($term = trim((string) $request->query('search'))) {
            $digits = preg_replace('/\D/', '', $term);
            $q->where(fn ($w) => $w->where('name', 'ilike', "%{$term}%")->orWhere('email', 'ilike', "%{$term}%")
                ->when(strlen($digits) >= 3, fn ($w) => $w->orWhere('cpf', 'like', "%{$digits}%")->orWhere('phone', 'like', "%{$digits}%")));
        }
        $page = $q->paginate(30);
        $page->getCollection()->transform(fn (Customer $c) => [
            'id' => $c->id, 'name' => $c->name, 'email' => $c->email, 'phone' => $c->phone, 'cpf' => $c->cpf,
            'marketing_opt_in' => $c->marketing_opt_in, 'created_at' => $c->created_at?->toIso8601String(),
            'last_login_at' => $c->last_login_at?->toIso8601String(),
            'orders_count' => (int) $c->orders_count, 'total_spent' => number_format((float) ($c->total_spent ?? 0), 2, '.', ''),
            'last_order_at' => $c->last_order_at ? \Illuminate\Support\Carbon::parse($c->last_order_at)->toIso8601String() : null,
        ]);

        return $page;
    }

    public function show(int $id)
    {
        $c = Customer::query()->findOrFail($id);

        return [
            ...$c->only(['id', 'name', 'email', 'phone', 'cpf', 'marketing_opt_in']),
            'birth_date' => $c->birth_date?->format('Y-m-d'),
            'created_at' => $c->created_at?->toIso8601String(),
            'last_login_at' => $c->last_login_at?->toIso8601String(),
            'addresses' => $c->addresses()->get(),
            'orders' => $c->orders()->where('user_id', $c->user_id)->latest('id')->get(['id', 'number', 'status', 'total', 'created_at'])
                ->map(fn (Order $o) => [...$o->only(['id', 'number', 'status', 'status_label', 'total']), 'created_at' => $o->created_at?->toIso8601String()]),
        ];
    }
}
