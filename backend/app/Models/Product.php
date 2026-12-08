<?php

namespace App\Models;

use App\Models\Concerns\BelongsToUser;
use App\Support\Slug;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphMany;

class Product extends Model
{
    use BelongsToUser;

    protected $fillable = [
        'name', 'sku', 'category_id', 'description', 'type', 'supplier_id', 'pricing_method', 'profit_rate',
        'purchase_cost', 'additional_cost', 'manual_price', 'stock_min', 'stock_unit', 'notes',
        // Loja virtual
        'slug', 'store_active', 'featured', 'promo_price', 'promo_starts_at', 'promo_ends_at', 'material_finish',
        'dimensions', 'weight_grams', 'warranty', 'allow_preorder', 'seo_title', 'seo_description',
    ];

    protected $casts = [
        'profit_rate' => 'decimal:4', 'purchase_cost' => 'decimal:4', 'additional_cost' => 'decimal:4',
        'manual_price' => 'decimal:2', 'material_cost' => 'decimal:8', 'unit_cost' => 'decimal:8',
        'sale_price' => 'decimal:2', 'unit_profit' => 'decimal:4', 'real_margin' => 'decimal:4',
        'stock_qty' => 'decimal:4', 'stock_min' => 'decimal:4',
        'store_active' => 'boolean', 'featured' => 'boolean', 'allow_preorder' => 'boolean', 'published_at' => 'datetime',
        'promo_price' => 'decimal:2', 'promo_starts_at' => 'datetime', 'promo_ends_at' => 'datetime', 'weight_grams' => 'decimal:2',
        'sold_count' => 'integer',
    ];

    protected static function booted(): void
    {
        static::saving(function (Product $p) {
            if (! $p->slug && $p->name) {
                $p->slug = Slug::unique($p, $p->name);
            }
            if ($p->store_active && ! $p->published_at) {
                $p->published_at = now();
            }
        });
    }

    protected $appends = ['photo_url'];

    public function getPhotoUrlAttribute(): ?string
    {
        return $this->photo_path ? asset('storage/'.$this->photo_path) : null;
    }

    public function category(): BelongsTo { return $this->belongsTo(Category::class); }
    public function supplier(): BelongsTo { return $this->belongsTo(Supplier::class); }
    public function components(): HasMany { return $this->hasMany(ProductComponent::class); }
    public function expenses(): BelongsToMany { return $this->belongsToMany(Expense::class); }
    public function movements(): MorphMany { return $this->morphMany(StockMovement::class, 'item'); }
    public function priceHistories(): MorphMany { return $this->morphMany(PriceHistory::class, 'item'); }
    public function productions(): HasMany { return $this->hasMany(Production::class); }
    public function images(): HasMany { return $this->hasMany(ProductImage::class)->orderBy('position')->orderBy('id'); }
}
