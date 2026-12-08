<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SaleItem extends Model
{
    protected $fillable = ['sale_id', 'product_id', 'name', 'sku', 'quantity', 'unit_price', 'unit_cost', 'total', 'stock_deducted_qty', 'produced_qty'];

    protected $casts = ['quantity' => 'integer', 'unit_price' => 'decimal:2', 'unit_cost' => 'decimal:4', 'total' => 'decimal:2', 'stock_deducted_qty' => 'integer', 'produced_qty' => 'integer'];

    public function sale(): BelongsTo
    {
        return $this->belongsTo(Sale::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
