<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProductImage extends Model
{
    protected $fillable = ['product_id', 'path', 'alt', 'position'];

    protected $casts = ['position' => 'integer'];

    protected $appends = ['url'];

    protected $hidden = ['path'];

    public function getUrlAttribute(): string
    {
        return asset('storage/'.$this->path);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
