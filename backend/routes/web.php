<?php

use App\Http\Controllers\Store\StorePageController;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Session\Middleware\StartSession;
use Illuminate\Support\Facades\Route;
use Illuminate\View\Middleware\ShareErrorsFromSession;

// Páginas públicas da loja (com SEO no HTML), sitemap e robots. Sem sessão nem cookies.
Route::withoutMiddleware([StartSession::class, ShareErrorsFromSession::class, PreventRequestForgery::class, EncryptCookies::class, AddQueuedCookiesToResponse::class])
    ->group(function () {
        Route::get('/loja/{path?}', [StorePageController::class, 'page'])->where('path', '.*');
        Route::get('/sitemap.xml', [StorePageController::class, 'sitemap']);
        Route::get('/robots.txt', [StorePageController::class, 'robots']);
        // Raiz e demais endereços: a loja no domínio próprio, ou o painel.
        Route::get('/', [StorePageController::class, 'other']);
        Route::fallback([StorePageController::class, 'other']);
    });
