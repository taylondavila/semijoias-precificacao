<?php

namespace App\Models;

use App\Models\Concerns\BelongsToUser;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Venda feita pessoalmente, fora da loja online. */
class Sale extends Model
{
    use BelongsToUser;

    public const STATUSES = ['concluida', 'cancelada'];

    protected $fillable = ['number', 'sold_at', 'status', 'customer_name', 'customer_phone', 'place', 'subtotal', 'discount', 'total',
        'cost_total', 'payment_method', 'payment_status', 'installments', 'notes', 'cancelled_at', 'user_id'];

    protected $casts = [
        'number' => 'integer', 'sold_at' => 'date:Y-m-d', 'subtotal' => 'decimal:2', 'discount' => 'decimal:2', 'total' => 'decimal:2',
        'cost_total' => 'decimal:4', 'installments' => 'integer', 'cancelled_at' => 'datetime',
    ];

    protected $appends = ['code'];

    /** Número para mostrar: V-0001. */
    public function getCodeAttribute(): string
    {
        return 'V-'.str_pad((string) $this->number, 4, '0', STR_PAD_LEFT);
    }

    public function items(): HasMany
    {
        return $this->hasMany(SaleItem::class)->orderBy('id');
    }

    public function entries(): HasMany
    {
        return $this->hasMany(FinanceEntry::class)->orderBy('due_date')->orderBy('id');
    }
}
