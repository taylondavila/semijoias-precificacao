<?php

namespace App\Models;

use App\Support\Pricing;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProductComponent extends Model
{
    protected $fillable = ['material_id', 'quantity'];

    protected $casts = ['quantity' => 'decimal:4'];

    protected $appends = ['cost'];

    public function getCostAttribute(): string
    {
        return Pricing::str(Pricing::d($this->quantity)->multipliedBy(Pricing::d($this->material?->unit_cost)), 4);
    }

    public function product(): BelongsTo { return $this->belongsTo(Product::class); }
    public function material(): BelongsTo { return $this->belongsTo(Material::class); }
}
