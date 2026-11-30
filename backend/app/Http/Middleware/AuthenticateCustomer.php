<?php

namespace App\Http\Middleware;

use App\Models\Customer;
use App\Services\StoreContext;
use Closure;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpFoundation\Response;

/**
 * Identifica a cliente da loja pelo token Bearer, sem tocar no Auth do Laravel
 * (o Auth é do painel; o escopo por dona da loja depende dele).
 * Uso: `customer` (obrigatório) ou `customer:optional`.
 */
class AuthenticateCustomer
{
    public const TOKEN_DAYS = 30;

    public function __construct(private StoreContext $store) {}

    public function handle(Request $request, Closure $next, ?string $mode = null): Response
    {
        $customer = self::resolve($request, $this->store);
        if (! $customer && $mode !== 'optional') {
            abort(401, 'Entre na sua conta para continuar.');
        }
        $request->attributes->set('customer', $customer);

        return $next($request);
    }

    public static function resolve(Request $request, StoreContext $store): ?Customer
    {
        $raw = $request->bearerToken();
        if (! $raw) {
            return null;
        }
        $token = PersonalAccessToken::findToken($raw);
        if (! $token || $token->tokenable_type !== Customer::class || ($token->expires_at && $token->expires_at->isPast())) {
            return null;
        }
        $customer = Customer::withoutGlobalScopes()->find($token->tokenable_id);
        if (! $customer || $customer->user_id !== $store->ownerId()) {
            return null;
        }
        if (! $token->last_used_at || $token->last_used_at->lt(now()->subMinutes(10))) {
            $token->forceFill(['last_used_at' => now()])->saveQuietly();
        }

        return $customer->withAccessToken($token);
    }
}
