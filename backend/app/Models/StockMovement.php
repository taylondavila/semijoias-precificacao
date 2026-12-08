<?php

namespace App\Models;

use App\Models\Concerns\BelongsToUser;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Auth;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class StockMovement extends Model
{
    use BelongsToUser;

    public const TYPES = ['entrada', 'saida', 'producao', 'perda', 'ajuste'];

    protected $fillable = ['item_type', 'item_id', 'type', 'quantity', 'unit_cost', 'balance_after', 'production_id', 'notes'];

    /** Quem aparece como responsável quando a movimentação é automática (ex.: pagamento aprovado na loja). */
    private static ?string $actorLabel = null;

    /** Roda $fn registrando as movimentações em nome de um processo automático, e não do usuário logado. */
    public static function actingAs(string $label, callable $fn): mixed
    {
        $prev = self::$actorLabel;
        self::$actorLabel = $label;
        try {
            return $fn();
        } finally {
            self::$actorLabel = $prev;
        }
    }

    protected static function booted(): void
    {
        // Toda movimentação guarda quem fez: o usuário do painel ou o processo automático.
        static::creating(function (StockMovement $m) {
            if ($m->responsible) {
                return;
            }
            $user = Auth::user();
            if (self::$actorLabel === null && $user instanceof User) {
                $m->created_by = $user->id;
                $m->responsible = mb_substr($user->name, 0, 120);
            } else {
                $m->responsible = self::$actorLabel ?? 'Sistema';
            }
        });
    }

    protected $casts = ['quantity' => 'decimal:4', 'unit_cost' => 'decimal:8', 'balance_after' => 'decimal:4'];

    public function item(): MorphTo { return $this->morphTo(); }

    public function production(): \Illuminate\Database\Eloquent\Relations\BelongsTo { return $this->belongsTo(Production::class); }
}
