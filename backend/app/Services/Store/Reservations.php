<?php

namespace App\Services\Store;

use Illuminate\Support\Facades\DB;

/**
 * Estoque reservado por pedidos aguardando pagamento e ainda dentro do prazo.
 * A baixa definitiva acontece quando o pagamento é aprovado; pedidos expirados
 * ou cancelados deixam de reservar automaticamente.
 */
class Reservations
{
    /** @var array<int, int> */
    private array $cache = [];

    /**
     * @param  iterable<int>  $productIds
     * @return array<int, int>
     */
    public function for(iterable $productIds, ?int $exceptOrderId = null): array
    {
        $ids = collect($productIds)->map(fn ($i) => (int) $i)->unique()->values();
        $missing = $exceptOrderId ? $ids : $ids->reject(fn ($id) => array_key_exists($id, $this->cache));
        if ($missing->isNotEmpty()) {
            $rows = DB::table('order_items')
                ->join('orders', 'orders.id', '=', 'order_items.order_id')
                ->whereIn('order_items.product_id', $missing)
                ->where('orders.status', 'aguardando_pagamento')
                ->where('orders.expires_at', '>', now())
                ->where('order_items.preorder', false)
                ->when($exceptOrderId, fn ($q) => $q->where('orders.id', '!=', $exceptOrderId))
                ->groupBy('order_items.product_id')
                ->selectRaw('order_items.product_id, SUM(order_items.quantity) as qty')
                ->pluck('qty', 'product_id');
            if ($exceptOrderId) {
                return $ids->mapWithKeys(fn ($id) => [$id => (int) ($rows[$id] ?? 0)])->all();
            }
            foreach ($missing as $id) {
                $this->cache[$id] = (int) ($rows[$id] ?? 0);
            }
        }

        return $ids->mapWithKeys(fn ($id) => [$id => $this->cache[$id]])->all();
    }

    public function of(int $productId): int
    {
        return $this->for([$productId])[$productId];
    }

    public function forget(): void
    {
        $this->cache = [];
    }
}
