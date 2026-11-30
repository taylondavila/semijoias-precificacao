<?php

namespace App\Services\Finance;

use App\Models\FinanceCategory;
use App\Models\FinanceEntry;
use App\Models\Order;

/**
 * Liga os pedidos da loja ao financeiro: pedido pago vira receita recebida;
 * pedido cancelado, expirado ou de volta a pendente tira a receita.
 */
class OrderRevenue
{
    public function sync(Order $order): void
    {
        $entry = FinanceEntry::withoutGlobalScopes()->where('order_id', $order->id)->first();
        if (! in_array($order->status, Order::PAID, true)) {
            $entry?->delete();

            return;
        }
        if ($entry) {
            return;
        }
        $day = ($order->paid_at ?? now())->toDateString();
        FinanceEntry::withoutGlobalScopes()->create([
            'user_id' => $order->user_id, 'kind' => 'receita', 'description' => "Pedido {$order->number} · {$order->customer_name}",
            'category_id' => FinanceCategory::system($order->user_id, 'receita', 'Vendas da loja')->id,
            'amount' => $order->total, 'due_date' => $day, 'paid_at' => $day, 'payment_method' => $order->payment_method,
            'contact' => $order->customer_name, 'order_id' => $order->id, 'source' => 'pedido',
        ]);
    }
}
