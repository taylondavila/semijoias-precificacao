<?php

namespace App\Models;

use App\Models\Concerns\BelongsToUser;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class PriceHistory extends Model
{
    use BelongsToUser;

    protected $fillable = ['user_id', 'item_type', 'item_id', 'old_cost', 'new_cost', 'old_price', 'new_price', 'reason'];

    protected $casts = ['old_cost' => 'decimal:8', 'new_cost' => 'decimal:8', 'old_price' => 'decimal:2', 'new_price' => 'decimal:2'];

    public function item(): MorphTo { return $this->morphTo(); }
}
