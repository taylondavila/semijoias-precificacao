<?php

namespace App\Models;

use App\Models\Concerns\BelongsToUser;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class FinanceCategory extends Model
{
    use BelongsToUser;

    public const KINDS = ['receita', 'despesa'];

    /** Categorias criadas para toda conta. */
    public const DEFAULTS = [
        ['Vendas da loja', 'receita'], ['Vendas fora da loja', 'receita'], ['Outras receitas', 'receita'],
        ['Compra de materiais', 'despesa'], ['Embalagens', 'despesa'], ['Frete e correios', 'despesa'],
        ['Taxas e tarifas', 'despesa'], ['Impostos', 'despesa'], ['Marketing', 'despesa'],
        ['Aluguel e contas', 'despesa'], ['Mão de obra', 'despesa'], ['Outras despesas', 'despesa'],
    ];

    protected $fillable = ['name', 'kind', 'color', 'user_id'];

    public function entries(): HasMany
    {
        return $this->hasMany(FinanceEntry::class, 'category_id');
    }

    /** Cria as categorias padrão da conta. */
    public static function seedDefaults(int $userId): void
    {
        foreach (self::DEFAULTS as [$name, $kind]) {
            static::withoutGlobalScopes()->firstOrCreate(['user_id' => $userId, 'kind' => $kind, 'name' => $name]);
        }
    }

    /** Busca (ou cria) uma categoria do sistema para lançamentos automáticos. */
    public static function system(int $userId, string $kind, string $name): self
    {
        return static::withoutGlobalScopes()->firstOrCreate(['user_id' => $userId, 'kind' => $kind, 'name' => $name]);
    }
}
