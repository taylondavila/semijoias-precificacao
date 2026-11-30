<?php

namespace App\Support;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

/** Gera slugs amigáveis e únicos por dono (user_id) para URLs da loja. */
final class Slug
{
    public static function unique(Model $model, string $source): string
    {
        $base = Str::slug($source) ?: 'item';
        $base = Str::limit($base, 120, '');
        $slug = $base;
        $i = 2;
        while (self::taken($model, $slug)) {
            $slug = "{$base}-{$i}";
            $i++;
        }

        return $slug;
    }

    private static function taken(Model $model, string $slug): bool
    {
        return $model->newQueryWithoutScopes()
            ->where('user_id', $model->user_id ?? auth()->id())
            ->where('slug', $slug)
            ->when($model->exists, fn ($q) => $q->whereKeyNot($model->getKey()))
            ->exists();
    }
}
