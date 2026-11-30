<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class OrderItem extends Model
{
    protected $guarded = ['id'];

    protected $casts = ['quantity' => 'integer', 'unit_price' => 'decimal:2', 'original_price' => 'decimal:2', 'total' => 'decimal:2', 'preorder' => 'boolean', 'stock_deducted_qty' => 'integer'];
}
