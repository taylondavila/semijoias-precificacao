<?php

namespace App\Models;

use App\Models\Concerns\BelongsToUser;
use App\Support\Slug;
use Illuminate\Database\Eloquent\Model;

class Category extends Model
{
    use BelongsToUser;

    protected $fillable = ['user_id', 'name', 'type', 'slug', 'store_visible', 'store_position'];

    protected $casts = ['store_visible' => 'boolean', 'store_position' => 'integer'];

    protected static function booted(): void
    {
        static::saving(function (Category $c) {
            if (! $c->slug && $c->name) {
                $c->slug = Slug::unique($c, $c->name);
            }
        });
    }

    public const DEFAULTS = [
        ['Correntes', 'ambos'], ['Colares', 'produto'], ['Pulseiras', 'produto'], ['Brincos', 'produto'],
        ['Anéis', 'produto'], ['Pingentes', 'ambos'], ['Tornozeleiras', 'produto'], ['Kits e conjuntos', 'produto'],
        ['Componentes e materiais', 'material'], ['Embalagens', 'material'],
    ];
}
