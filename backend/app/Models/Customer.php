<?php

namespace App\Models;

use App\Models\Concerns\BelongsToUser;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Laravel\Sanctum\HasApiTokens;

/** Cliente da loja virtual. Não acessa o painel: o token dela só vale nas rotas /store/account. */
class Customer extends Model
{
    use BelongsToUser, HasApiTokens;

    protected $fillable = ['user_id', 'name', 'email', 'password', 'cpf', 'phone', 'birth_date', 'marketing_opt_in'];

    protected $hidden = ['password'];

    protected function casts(): array
    {
        return [
            'password' => 'hashed',
            'birth_date' => 'date:Y-m-d',
            'marketing_opt_in' => 'boolean',
            'last_login_at' => 'datetime',
        ];
    }

    protected function email(): \Illuminate\Database\Eloquent\Casts\Attribute
    {
        return \Illuminate\Database\Eloquent\Casts\Attribute::set(fn ($v) => mb_strtolower(trim((string) $v)));
    }

    public function addresses(): HasMany
    {
        return $this->hasMany(CustomerAddress::class)->orderByDesc('is_default')->orderBy('id');
    }

    public function orders(): HasMany
    {
        return $this->hasMany(Order::class)->withoutGlobalScopes();
    }
}
