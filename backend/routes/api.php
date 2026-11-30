<?php

use App\Http\Controllers\Api;
use App\Http\Controllers\Store;
use Illuminate\Support\Facades\Route;

Route::post('/register', [Api\AuthController::class, 'register'])->middleware('throttle:10,1');
Route::post('/login', [Api\AuthController::class, 'login'])->middleware('throttle:10,1');

// Loja virtual (público, sem login)
Route::prefix('store')->middleware('throttle:180,1')->group(function () {
    Route::get('/config', [Store\CatalogController::class, 'config']);
    Route::get('/home', [Store\CatalogController::class, 'home']);
    Route::get('/products', [Store\CatalogController::class, 'products']);
    Route::get('/products/{slug}', [Store\CatalogController::class, 'show']);
    Route::post('/shipping', [Store\CatalogController::class, 'shipping']);
    Route::post('/cart', [Store\CheckoutController::class, 'quote']);
    Route::post('/orders', [Store\CheckoutController::class, 'place'])->middleware('throttle:10,1');
    Route::post('/orders/lookup', [Store\CheckoutController::class, 'lookup'])->middleware('throttle:20,1');
    Route::get('/orders/{number}', [Store\CheckoutController::class, 'show']);
});

Route::middleware('auth:sanctum')->group(function () {
    Route::get('/me', [Api\AuthController::class, 'me']);
    Route::post('/logout', [Api\AuthController::class, 'logout']);

    Route::apiResource('categories', Api\CategoryController::class)->parameters(['categories' => 'id']);
    Route::apiResource('units', Api\UnitController::class)->parameters(['units' => 'id']);
    Route::apiResource('suppliers', Api\SupplierController::class)->parameters(['suppliers' => 'id']);
    Route::apiResource('coupons', Api\CouponController::class)->parameters(['coupons' => 'id']);
    Route::get('/orders', [Api\OrderController::class, 'index']);
    Route::get('/orders/{order}', [Api\OrderController::class, 'show']);
    Route::put('/orders/{order}/status', [Api\OrderController::class, 'status']);
    Route::apiResource('expenses', Api\ExpenseController::class)->parameters(['expenses' => 'id']);

    Route::apiResource('materials', Api\MaterialController::class);
    Route::post('/materials/{material}/photo', [Api\MaterialController::class, 'photo']);

    Route::apiResource('products', Api\ProductController::class);
    Route::post('/products/{product}/photo', [Api\ProductController::class, 'photo']);
    Route::post('/products/{product}/images', [Api\ProductController::class, 'addImages']);
    Route::put('/products/{product}/images/{image}', [Api\ProductController::class, 'updateImage']);
    Route::delete('/products/{product}/images/{image}', [Api\ProductController::class, 'deleteImage']);
    Route::get('/products/{product}/history', [Api\ProductController::class, 'history']);
    Route::get('/products/{product}/requirements', [Api\ProductController::class, 'requirements']);

    Route::post('/pricing/calculate', [Api\PricingController::class, 'calculate']);

    Route::get('/stock', [Api\StockController::class, 'overview']);
    Route::get('/stock/movements', [Api\StockController::class, 'movements']);
    Route::post('/stock/movements', [Api\StockController::class, 'store']);
    Route::get('/stock/alerts', [Api\StockController::class, 'alerts']);
    Route::get('/productions', [Api\StockController::class, 'productions']);
    Route::post('/productions', [Api\StockController::class, 'produce']);

    Route::get('/price-table', [Api\PriceTableController::class, 'index']);
    Route::get('/price-table/export', [Api\PriceTableController::class, 'export']);
    Route::post('/price-table/bulk-update', [Api\PriceTableController::class, 'bulkUpdate']);

    Route::get('/dashboard', Api\DashboardController::class);
    Route::get('/reports/{type}', [Api\ReportController::class, 'show']);

    Route::get('/settings', [Api\SettingController::class, 'show']);
    Route::put('/settings', [Api\SettingController::class, 'update']);
    Route::get('/settings/store', [Api\SettingController::class, 'store']);
    Route::put('/settings/store', [Api\SettingController::class, 'updateStore']);
    Route::post('/settings/logo', [Api\SettingController::class, 'logo']);
});
