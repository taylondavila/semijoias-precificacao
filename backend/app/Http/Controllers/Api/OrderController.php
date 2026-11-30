<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Services\Payments\OrderPayments;
use App\Services\Store\Checkout;
use App\Services\Store\OrderStatus;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Pedidos da loja virtual no painel. */
class OrderController extends Controller
{
    public function index(Request $request)
    {
        Checkout::expireStale(auth()->id());
        $q = Order::query()->withCount('items')->latest('id');
        if ($s = $request->query('status')) {
            $q->where('status', $s);
        }
        if ($term = trim((string) $request->query('search'))) {
            $q->where(fn ($w) => $w->where('number', 'ilike', "%{$term}%")->orWhere('customer_name', 'ilike', "%{$term}%")
                ->orWhere('customer_email', 'ilike', "%{$term}%"));
        }
        $counts = Order::query()->selectRaw('status, count(*) as n')->groupBy('status')->pluck('n', 'status')->map(fn ($n) => (int) $n);

        return [...$q->paginate(30)->toArray(), 'counts' => $counts];
    }

    public function show(Order $order)
    {
        return $order->load('items');
    }

    public function status(Request $request, Order $order, OrderStatus $svc)
    {
        $data = $request->validate([
            'status' => ['required', Rule::in(array_keys(Order::STATUSES))],
            'tracking_code' => ['nullable', 'string', 'max:60'],
            'admin_notes' => ['nullable', 'string', 'max:2000'],
        ]);

        return $svc->change($order, $data['status'], $data['tracking_code'] ?? null, $data['admin_notes'] ?? null);
    }

    /** Consulta o pagamento no Mercado Pago agora (se o aviso automático atrasar). */
    public function syncPayment(Order $order, OrderPayments $payments)
    {
        abort_unless($payments->enabled() && $order->payment_id, 422, 'Este pedido não tem pagamento online para consultar.');
        $payments->sync($order->payment_id, $order);

        return $order->fresh('items');
    }
}
