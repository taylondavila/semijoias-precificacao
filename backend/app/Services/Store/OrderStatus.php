<?php

namespace App\Services\Store;

use App\Models\Order;
use App\Models\Product;
use App\Services\Finance\OrderRevenue;
use App\Services\StockService;
use Illuminate\Support\Facades\DB;

/**
 * Mudança de status feita pelo painel. Pagamento aprovado baixa o estoque e
 * soma às vendas (e ao financeiro); cancelar ou voltar para pendente devolve o que foi baixado.
 */
class OrderStatus
{
    public function __construct(private StockService $stock, private StoreMail $mail, private OrderRevenue $revenue) {}

    public function change(Order $order, string $status, ?string $tracking = null, ?string $notes = null): Order
    {
        $old = null;
        $oldTracking = null;
        $result = DB::transaction(function () use ($order, $status, $tracking, $notes, &$old, &$oldTracking) {
            $order = Order::query()->lockForUpdate()->findOrFail($order->id);
            $old = $order->status;
            $oldTracking = $order->tracking_code;
            $paid = in_array($status, Order::PAID, true);

            if ($paid && ! $order->stock_deducted) {
                foreach ($order->items as $item) {
                    $p = $item->product_id ? Product::find($item->product_id) : null;
                    if (! $p) {
                        continue;
                    }
                    $take = min($item->quantity, max(0, (int) floor((float) $p->stock_qty)));
                    if ($take > 0) {
                        $this->stock->move($p, 'saida', $take, null, "Venda na loja · pedido {$order->number}");
                    }
                    $item->update(['stock_deducted_qty' => $take]);
                    $p->newQuery()->whereKey($p->id)->increment('sold_count', $item->quantity);
                }
                $order->stock_deducted = true;
                $order->paid_at ??= now();
            } elseif (! $paid && $order->stock_deducted) {
                foreach ($order->items as $item) {
                    $p = $item->product_id ? Product::find($item->product_id) : null;
                    if (! $p) {
                        continue;
                    }
                    if ($item->stock_deducted_qty > 0) {
                        $this->stock->move($p, 'entrada', $item->stock_deducted_qty, $p->unit_cost, "Estorno · pedido {$order->number} ({$status})");
                    }
                    $item->update(['stock_deducted_qty' => 0]);
                    $p->newQuery()->whereKey($p->id)->where('sold_count', '>=', $item->quantity)->decrement('sold_count', $item->quantity);
                }
                $order->stock_deducted = false;
            }

            if ($status === 'aguardando_pagamento' && (! $order->expires_at || $order->expires_at->isPast())) {
                $order->expires_at = now()->addHours(48);
            }
            $order->status = $status;
            if ($tracking !== null) {
                $order->tracking_code = $tracking ?: null;
            }
            if ($notes !== null) {
                $order->admin_notes = $notes ?: null;
            }
            $order->save();
            $this->revenue->sync($order);

            return $order->load('items');
        });
        // Avisa a cliente (pagamento aprovado, envio com rastreio, cancelamento).
        $this->mail->statusChanged($result, $old, $oldTracking);

        return $result;
    }
}
