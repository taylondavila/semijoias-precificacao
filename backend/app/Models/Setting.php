<?php

namespace App\Models;

use App\Models\Concerns\BelongsToUser;
use Illuminate\Database\Eloquent\Model;

class Setting extends Model
{
    use BelongsToUser;

    protected $fillable = ['user_id', 'store_name', 'logo_path', 'currency', 'default_rate', 'default_method', 'default_expense_pct', 'expected_margin', 'store_enabled', 'store_config'];

    protected $casts = ['store_enabled' => 'boolean', 'store_config' => 'array', 'default_rate' => 'decimal:4', 'default_expense_pct' => 'decimal:4', 'expected_margin' => 'decimal:4'];

    protected $appends = ['logo_url'];

    public function getLogoUrlAttribute(): ?string
    {
        return $this->logo_path ? asset('storage/'.$this->logo_path) : null;
    }

    public static function current(): self
    {
        return static::firstOrCreate(['user_id' => auth()->id()]);
    }
}
