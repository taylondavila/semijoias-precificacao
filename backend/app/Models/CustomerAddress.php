<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class CustomerAddress extends Model
{
    protected $fillable = ['label', 'recipient', 'cep', 'street', 'number', 'complement', 'district', 'city', 'state', 'is_default'];

    protected $hidden = ['customer_id'];

    protected function casts(): array
    {
        return ['is_default' => 'boolean'];
    }
}
