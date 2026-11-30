<?php

namespace App\Providers;

use App\Models\User;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Laravel\Sanctum\Sanctum;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        // Uma loja por requisição: o middleware escolhe (X-Loja ou /loja/{slug}) e todos os serviços usam a mesma.
        $this->app->scoped(\App\Services\StoreContext::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // Cada limite tem a sua chave: navegar na loja não consome o limite de pedidos ou de login.
        $limit = fn (string $name, int $perMinute) => RateLimiter::for($name, fn (Request $r) => Limit::perMinute($perMinute)->by($name.'|'.$r->ip()));
        $limit('auth', 10);
        $limit('store', 240);
        $limit('store-orders', 10);
        $limit('store-lookup', 20);
        $limit('webhooks', 600);
        $limit('store-auth', 10);

        // Token de cliente da loja nunca abre o painel (auth:sanctum é só para usuários do sistema).
        Sanctum::authenticateAccessTokensUsing(fn ($token, bool $isValid) => $isValid && $token->tokenable_type === User::class);
    }
}
