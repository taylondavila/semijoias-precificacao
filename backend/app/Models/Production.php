<?php

namespace App\Models;

use App\Models\Concerns\BelongsToUser;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Production extends Model
{
    use BelongsToUser;

    protected $fillable = ['product_id', 'quantity', 'unit_cost', 'total_cost', 'notes'];

    protected $casts = ['quantity' => 'decimal:4', 'unit_cost' => 'decimal:8', 'total_cost' => 'decimal:8'];

    public function product(): BelongsTo { return $this->belongsTo(Product::class); }
    public function movements(): HasMany { return $this->hasMany(StockMovement::class); }
}
