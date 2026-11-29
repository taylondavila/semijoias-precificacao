<?php

namespace App\Models;

use App\Models\Concerns\BelongsToUser;
use Illuminate\Database\Eloquent\Model;

class Category extends Model
{
    use BelongsToUser;

    protected $fillable = ['user_id', 'name', 'type'];

    public const DEFAULTS = [
        ['Correntes', 'ambos'], ['Colares', 'produto'], ['Pulseiras', 'produto'], ['Brincos', 'produto'],
        ['Anéis', 'produto'], ['Pingentes', 'ambos'], ['Tornozeleiras', 'produto'], ['Kits e conjuntos', 'produto'],
        ['Componentes e materiais', 'material'], ['Embalagens', 'material'],
    ];
}
