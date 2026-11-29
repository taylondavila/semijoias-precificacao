<?php

namespace App\Models;

use App\Models\Concerns\BelongsToUser;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class StockMovement extends Model
{
    use BelongsToUser;

    public const TYPES = ['entrada', 'saida', 'producao', 'perda', 'ajuste'];

    protected $fillable = ['item_type', 'item_id', 'type', 'quantity', 'unit_cost', 'balance_after', 'production_id', 'notes'];

    protected $casts = ['quantity' => 'decimal:4', 'unit_cost' => 'decimal:8', 'balance_after' => 'decimal:4'];

    public function item(): MorphTo { return $this->morphTo(); }

    public function production(): \Illuminate\Database\Eloquent\Relations\BelongsTo { return $this->belongsTo(Production::class); }
}
