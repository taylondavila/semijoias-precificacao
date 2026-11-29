<?php

namespace App\Models;

use App\Models\Concerns\BelongsToUser;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class Expense extends Model
{
    use BelongsToUser;

    public const TYPES = ['embalagem', 'mao_de_obra', 'taxa_cartao', 'taxa_marketplace', 'impostos', 'frete_compra', 'perdas', 'outra'];

    protected $fillable = ['name', 'type', 'mode', 'value', 'is_default'];

    protected $casts = ['value' => 'decimal:4', 'is_default' => 'boolean'];

    public function products(): BelongsToMany
    {
        return $this->belongsToMany(Product::class);
    }
}
