<?php

namespace App\Models;

use App\Models\Concerns\BelongsToUser;
use Illuminate\Database\Eloquent\Model;

class Unit extends Model
{
    use BelongsToUser;

    protected $fillable = ['user_id', 'name', 'abbreviation'];

    public const DEFAULTS = [
        ['Unidade', 'un'], ['Centímetro', 'cm'], ['Metro', 'm'], ['Grama', 'g'], ['Pacote', 'pct'], ['Par', 'par'],
    ];
}
