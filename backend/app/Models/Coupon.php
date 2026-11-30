<?php

namespace App\Models;

use App\Models\Concerns\BelongsToUser;
use Illuminate\Database\Eloquent\Model;

class Coupon extends Model
{
    use BelongsToUser;

    protected $fillable = ['user_id', 'code', 'type', 'value', 'min_subtotal', 'starts_at', 'ends_at', 'max_uses', 'used_count', 'active'];

    protected $casts = [
        'value' => 'decimal:2', 'min_subtotal' => 'decimal:2', 'starts_at' => 'datetime', 'ends_at' => 'datetime',
        'max_uses' => 'integer', 'used_count' => 'integer', 'active' => 'boolean',
    ];

    protected static function booted(): void
    {
        static::saving(fn (Coupon $c) => $c->code = mb_strtoupper(trim($c->code)));
    }
}
