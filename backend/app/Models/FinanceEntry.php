<?php

namespace App\Models;

use App\Models\Concerns\BelongsToUser;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class FinanceEntry extends Model
{
    use BelongsToUser;

    public const PAYMENT_METHODS = [
        'pix' => 'Pix', 'dinheiro' => 'Dinheiro', 'cartao' => 'Cartão de crédito', 'debito' => 'Cartão de débito',
        'boleto' => 'Boleto', 'transferencia' => 'Transferência', 'outro' => 'Outro',
    ];

    protected $fillable = ['kind', 'description', 'category_id', 'amount', 'due_date', 'paid_at', 'payment_method', 'contact', 'notes',
        'series_id', 'installment', 'installments', 'order_id', 'sale_id', 'source', 'user_id'];

    protected $casts = ['amount' => 'decimal:2', 'due_date' => 'date:Y-m-d', 'paid_at' => 'date:Y-m-d', 'installment' => 'integer', 'installments' => 'integer'];

    protected $appends = ['status'];

    public function category(): BelongsTo
    {
        return $this->belongsTo(FinanceCategory::class, 'category_id');
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    public function sale(): BelongsTo
    {
        return $this->belongsTo(Sale::class);
    }

    /** pago | atrasado | aberto */
    public function getStatusAttribute(): string
    {
        if ($this->paid_at) {
            return 'pago';
        }

        return $this->due_date && $this->due_date->lt(today()) ? 'atrasado' : 'aberto';
    }
}
