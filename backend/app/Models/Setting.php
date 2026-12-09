<?php

namespace App\Models;

use App\Models\Concerns\BelongsToUser;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class Setting extends Model
{
    use BelongsToUser;

    protected $fillable = ['user_id', 'store_name', 'logo_path', 'currency', 'default_rate', 'default_method', 'default_expense_pct', 'expected_margin', 'store_enabled', 'store_config', 'store_slug', 'custom_domain', 'custom_domain_token', 'custom_domain_verified_at', 'custom_domain_cf_id'];

    protected $hidden = ['custom_domain_token', 'custom_domain_cf_id'];

    protected $casts = ['store_enabled' => 'boolean', 'store_config' => 'array', 'default_rate' => 'decimal:4', 'default_expense_pct' => 'decimal:4', 'expected_margin' => 'decimal:4', 'custom_domain_verified_at' => 'datetime'];

    protected $appends = ['logo_url'];

    protected static function booted(): void
    {
        // Toda conta nova já nasce com o endereço da sua loja.
        static::created(fn (Setting $s) => $s->ensureSlug());
    }

    public function getLogoUrlAttribute(): ?string
    {
        return $this->logo_path ? asset('storage/'.$this->logo_path) : null;
    }

    /** Nomes que já são páginas da loja ou do sistema e não podem virar endereço de loja. */
    public const RESERVED_SLUGS = [
        'produtos', 'produto', 'categoria', 'carrinho', 'checkout', 'conta', 'pedido', 'favoritos', 'rastreio',
        'contato', 'trocas-e-devolucoes', 'privacidade', 'termos', 'loja', 'lojas', 'api', 'assets', 'storage', 'admin', 'painel',
    ];

    /** Garante que a conta tenha um endereço de loja (/loja/{store_slug}). */
    public function ensureSlug(): string
    {
        if ($this->store_slug) {
            return $this->store_slug;
        }
        $name = $this->store_name ?: User::whereKey($this->user_id)->value('name') ?: 'loja';
        $this->store_slug = self::uniqueSlug($name, $this->id);
        $this->saveQuietly();

        return $this->store_slug;
    }

    public static function uniqueSlug(string $source, ?int $exceptId = null): string
    {
        $base = Str::limit(Str::slug($source), 50, '') ?: 'loja';
        if (in_array($base, self::RESERVED_SLUGS, true)) {
            $base .= '-loja';
        }
        $slug = $base;
        for ($i = 2; static::withoutGlobalScopes()->where('store_slug', $slug)->when($exceptId, fn ($q) => $q->whereKeyNot($exceptId))->exists(); $i++) {
            $slug = "{$base}-{$i}";
        }

        return $slug;
    }

    /** O domínio próprio já foi verificado e é o endereço oficial da loja. */
    public function hasLiveDomain(): bool
    {
        return filled($this->custom_domain) && $this->custom_domain_verified_at !== null;
    }

    public static function current(): self
    {
        return static::firstOrCreate(['user_id' => auth()->id()]);
    }
}
