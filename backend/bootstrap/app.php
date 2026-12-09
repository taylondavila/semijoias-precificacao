<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // Atrás do proxy HTTPS do Easypanel (Traefik)
        $middleware->trustProxies(at: '*');
        // Domínios próprios das lojas que chegam pela Cloudflare (Worker)
        $middleware->prepend(\App\Http\Middleware\StoreDomainProxy::class);
        $middleware->alias(['customer' => \App\Http\Middleware\AuthenticateCustomer::class, 'store' => \App\Http\Middleware\ResolveStore::class]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
