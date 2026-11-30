<?php

namespace App\Models;

use App\Models\Concerns\BelongsToUser;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Order extends Model
{
    use BelongsToUser;

    public const STATUSES = [
        'aguardando_pagamento' => 'Aguardando pagamento',
        'pago' => 'Pagamento aprovado',
        'em_separacao' => 'Em separação',
        'enviado' => 'Enviado',
        'entregue' => 'Entregue',
        'cancelado' => 'Cancelado',
        'expirado' => 'Expirado',
    ];

    /** Pedidos que já baixaram (ou devem baixar) o estoque. */
    public const PAID = ['pago', 'em_separacao', 'enviado', 'entregue'];

    public const PAYMENT_METHODS = ['pix' => 'Pix', 'cartao' => 'Cartão de crédito', 'boleto' => 'Boleto bancário'];

    protected $guarded = ['id'];

    protected $hidden = ['access_token', 'ip'];

    protected $casts = [
        'marketing_opt_in' => 'boolean', 'gift_wrap' => 'boolean', 'stock_deducted' => 'boolean',
        'subtotal' => 'decimal:2', 'discount' => 'decimal:2', 'shipping_price' => 'decimal:2', 'gift_wrap_price' => 'decimal:2',
        'payment_discount' => 'decimal:2', 'total' => 'decimal:2', 'installments' => 'integer',
        'expires_at' => 'datetime', 'paid_at' => 'datetime', 'payment_data' => 'array', 'payment_attempts' => 'integer',
    ];

    protected $appends = ['status_label', 'payment_label'];

    public function customer(): \Illuminate\Database\Eloquent\Relations\BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(OrderItem::class);
    }

    public function getStatusLabelAttribute(): string
    {
        return self::STATUSES[$this->status] ?? $this->status;
    }

    public function getPaymentLabelAttribute(): string
    {
        return self::PAYMENT_METHODS[$this->payment_method] ?? $this->payment_method;
    }
}
