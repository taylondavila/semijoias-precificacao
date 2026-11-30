<?php

use App\Http\Controllers\Api;
use App\Http\Controllers\Store;
use Illuminate\Support\Facades\Route;

Route::post('/register', [Api\AuthController::class, 'register'])->middleware('throttle:auth');
Route::post('/login', [Api\AuthController::class, 'login'])->middleware('throttle:auth');

// Loja virtual (público, sem login)
Route::prefix('store')->middleware('throttle:store')->group(function () {
    Route::get('/config', [Store\CatalogController::class, 'config']);
    Route::get('/home', [Store\CatalogController::class, 'home']);
    Route::get('/products', [Store\CatalogController::class, 'products']);
    Route::get('/products/{slug}', [Store\CatalogController::class, 'show']);
    Route::post('/shipping', [Store\CatalogController::class, 'shipping']);
    Route::post('/cart', [Store\CheckoutController::class, 'quote']);
    Route::post('/orders', [Store\CheckoutController::class, 'place'])->middleware('throttle:store-orders');
    Route::post('/orders/lookup', [Store\CheckoutController::class, 'lookup'])->middleware('throttle:store-lookup');
    Route::get('/orders/{number}', [Store\CheckoutController::class, 'show']);
    Route::post('/orders/{number}/pay', [Store\CheckoutController::class, 'pay'])->middleware('throttle:store-orders');
});

// Avisos do Mercado Pago (fora do limite da loja)
Route::post('/store/webhooks/mercadopago', [Store\WebhookController::class, 'mercadoPago'])->middleware('throttle:webhooks');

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
    Route::post('/orders/{order}/sync-payment', [Api\OrderController::class, 'syncPayment']);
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
