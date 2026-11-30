<?php

namespace App\Models;

use App\Models\Concerns\BelongsToUser;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Storage;

/** Banner da página inicial da loja (carrossel). */
class StoreBanner extends Model
{
    use BelongsToUser;

    protected $fillable = ['title', 'highlight', 'subtitle', 'button_label', 'link', 'position', 'active', 'starts_at', 'ends_at'];

    protected $hidden = ['user_id', 'image_path', 'mobile_image_path'];

    protected $appends = ['image_url', 'mobile_image_url'];

    protected function casts(): array
    {
        return ['active' => 'boolean', 'starts_at' => 'datetime', 'ends_at' => 'datetime', 'position' => 'integer'];
    }

    public function getImageUrlAttribute(): ?string
    {
        return $this->image_path ? Storage::disk('public')->url($this->image_path) : null;
    }

    public function getMobileImageUrlAttribute(): ?string
    {
        return $this->mobile_image_path ? Storage::disk('public')->url($this->mobile_image_path) : null;
    }

    /** No ar agora: ativo e dentro do período (se houver). */
    public function scopeLive(Builder $q): Builder
    {
        return $q->where('active', true)
            ->where(fn ($w) => $w->whereNull('starts_at')->orWhere('starts_at', '<=', now()))
            ->where(fn ($w) => $w->whereNull('ends_at')->orWhere('ends_at', '>', now()));
    }
}
