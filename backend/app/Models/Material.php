<?php

namespace App\Models;

use App\Models\Concerns\BelongsToUser;
use App\Support\Pricing;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphMany;

class Material extends Model
{
    use BelongsToUser;

    public const CALC_TYPES = ['metro', 'pacote', 'unidade', 'personalizado'];

    protected $fillable = [
        'name', 'sku', 'category_id', 'description', 'calc_type', 'unit_id', 'quantity_purchased', 'purchase_cost',
        'cost_per_meter', 'pack_quantity', 'pack_cost', 'unit_cost_input', 'stock_min', 'supplier_id', 'notes',
    ];

    protected $casts = [
        'quantity_purchased' => 'decimal:4', 'purchase_cost' => 'decimal:4', 'cost_per_meter' => 'decimal:4',
        'pack_quantity' => 'decimal:4', 'pack_cost' => 'decimal:4', 'unit_cost_input' => 'decimal:4',
        'unit_cost' => 'decimal:8', 'average_cost' => 'decimal:8', 'stock_qty' => 'decimal:4', 'stock_min' => 'decimal:4',
    ];

    protected $appends = ['photo_url', 'consumption_unit', 'stock_value', 'low_stock'];

    protected static function booted(): void
    {
        static::saving(function (Material $m) {
            $m->unit_cost = Pricing::str(Pricing::materialUnitCost($m->only([
                'calc_type', 'cost_per_meter', 'pack_quantity', 'pack_cost', 'unit_cost_input', 'purchase_cost', 'quantity_purchased',
            ])), 8);
            if (! $m->exists || Pricing::d($m->average_cost)->isZero()) {
                $m->average_cost = $m->unit_cost;
            }
        });
    }

    /** Converte a quantidade comprada para a unidade de consumo (cm, peças...). */
    public function purchasedInConsumptionUnits(): string
    {
        $q = Pricing::d($this->quantity_purchased);

        return Pricing::str(match ($this->calc_type) {
            'metro' => $q->multipliedBy(100),
            'pacote' => $q->multipliedBy(Pricing::d($this->pack_quantity)),
            default => $q,
        }, 4);
    }

    /** Unidade em que componentes e estoque são medidos. */
    public function getConsumptionUnitAttribute(): string
    {
        return match ($this->calc_type) {
            'metro' => 'cm',
            'pacote', 'unidade' => 'un',
            default => $this->unit?->abbreviation ?? 'un',
        };
    }

    public function getStockValueAttribute(): string
    {
        return Pricing::str(Pricing::d($this->stock_qty)->multipliedBy(Pricing::d($this->average_cost)), 2);
    }

    public function getLowStockAttribute(): bool
    {
        return Pricing::d($this->stock_min)->isPositive() && Pricing::d($this->stock_qty)->isLessThanOrEqualTo(Pricing::d($this->stock_min));
    }

    public function getPhotoUrlAttribute(): ?string
    {
        return $this->photo_path ? asset('storage/'.$this->photo_path) : null;
    }

    public function category(): BelongsTo { return $this->belongsTo(Category::class); }
    public function unit(): BelongsTo { return $this->belongsTo(Unit::class); }
    public function supplier(): BelongsTo { return $this->belongsTo(Supplier::class); }
    public function components(): HasMany { return $this->hasMany(ProductComponent::class); }
    public function movements(): MorphMany { return $this->morphMany(StockMovement::class, 'item'); }
    public function priceHistories(): MorphMany { return $this->morphMany(PriceHistory::class, 'item'); }
}
