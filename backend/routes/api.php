<?php

use App\Http\Controllers\Api;
use App\Http\Controllers\Store;
use Illuminate\Support\Facades\Route;

Route::post('/register', [Api\AuthController::class, 'register'])->middleware('throttle:auth');
Route::post('/login', [Api\AuthController::class, 'login'])->middleware('throttle:auth');
Route::post('/forgot', [Api\AuthController::class, 'forgot'])->middleware('throttle:auth');
Route::post('/reset', [Api\AuthController::class, 'reset'])->middleware('throttle:auth');

// Loja virtual (público, sem login)
Route::prefix('store')->middleware(['throttle:store', 'store'])->group(function () {
    Route::get('/config', [Store\CatalogController::class, 'config']);
    Route::get('/home', [Store\CatalogController::class, 'home']);
    Route::get('/products', [Store\CatalogController::class, 'products']);
    Route::get('/products/{slug}', [Store\CatalogController::class, 'show']);
    Route::post('/shipping', [Store\CatalogController::class, 'shipping']);
    Route::post('/cart', [Store\CheckoutController::class, 'quote']);
    Route::post('/orders', [Store\CheckoutController::class, 'place'])->middleware(['throttle:store-orders', 'customer:optional']);
    Route::get('/domain-check', [Store\CatalogController::class, 'domainCheck']);
    Route::post('/orders/lookup', [Store\CheckoutController::class, 'lookup'])->middleware('throttle:store-lookup');
    Route::get('/orders/{number}', [Store\CheckoutController::class, 'show']);
    Route::post('/orders/{number}/pay', [Store\CheckoutController::class, 'pay'])->middleware('throttle:store-orders');

    // Conta da cliente (token próprio, separado do painel).
    Route::post('/account/register', [Store\AccountController::class, 'register'])->middleware('throttle:store-auth');
    Route::post('/account/login', [Store\AccountController::class, 'login'])->middleware('throttle:store-auth');
    Route::post('/account/forgot', [Store\AccountController::class, 'forgot'])->middleware('throttle:store-auth');
    Route::post('/account/reset', [Store\AccountController::class, 'reset'])->middleware('throttle:store-auth');
    Route::prefix('account')->middleware('customer')->group(function () {
        Route::get('/', [Store\AccountController::class, 'me']);
        Route::put('/', [Store\AccountController::class, 'update']);
        Route::post('/delete', [Store\AccountController::class, 'destroy'])->middleware('throttle:store-auth');
        Route::put('/password', [Store\AccountController::class, 'password'])->middleware('throttle:store-auth');
        Route::post('/logout', [Store\AccountController::class, 'logout']);
        Route::get('/orders', [Store\AccountController::class, 'orders']);
        Route::get('/orders/{number}', [Store\AccountController::class, 'order']);
        Route::post('/addresses', [Store\AccountController::class, 'storeAddress']);
        Route::put('/addresses/{id}', [Store\AccountController::class, 'updateAddress'])->whereNumber('id');
        Route::delete('/addresses/{id}', [Store\AccountController::class, 'destroyAddress'])->whereNumber('id');
    });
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
    Route::get('/banners', [Api\BannerController::class, 'index']);
    Route::post('/banners', [Api\BannerController::class, 'store']);
    Route::put('/banners/reorder', [Api\BannerController::class, 'reorder']);
    Route::put('/banners/{id}', [Api\BannerController::class, 'update'])->whereNumber('id');
    Route::post('/banners/{id}/image', [Api\BannerController::class, 'image'])->whereNumber('id');
    Route::delete('/banners/{id}', [Api\BannerController::class, 'destroy'])->whereNumber('id');
    Route::get('/customers', [Api\CustomerController::class, 'index']);
    Route::get('/customers/{id}', [Api\CustomerController::class, 'show'])->whereNumber('id');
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

    Route::prefix('finance')->controller(Api\FinanceController::class)->group(function () {
        Route::get('/summary', 'summary');
        Route::get('/categories', 'categories');
        Route::post('/categories', 'storeCategory');
        Route::put('/categories/{id}', 'updateCategory')->whereNumber('id');
        Route::delete('/categories/{id}', 'destroyCategory')->whereNumber('id');
        Route::get('/entries', 'index');
        Route::post('/entries', 'store');
        Route::get('/entries/{id}', 'show')->whereNumber('id');
        Route::put('/entries/{id}', 'update')->whereNumber('id');
        Route::delete('/entries/{id}', 'destroy')->whereNumber('id');
        Route::post('/entries/{id}/pay', 'pay')->whereNumber('id');
        Route::post('/entries/{id}/unpay', 'unpay')->whereNumber('id');
    });

    Route::get('/sales', [Api\SaleController::class, 'index']);
    Route::get('/sales/catalog', [Api\SaleController::class, 'catalog']);
    Route::post('/sales', [Api\SaleController::class, 'store']);
    Route::get('/sales/{id}', [Api\SaleController::class, 'show'])->whereNumber('id');
    Route::post('/sales/{id}/cancel', [Api\SaleController::class, 'cancel'])->whereNumber('id');
    Route::delete('/sales/{id}', [Api\SaleController::class, 'destroy'])->whereNumber('id');

    Route::get('/dashboard', Api\DashboardController::class);
    Route::get('/reports/{type}', [Api\ReportController::class, 'show']);

    Route::get('/settings', [Api\SettingController::class, 'show']);
    Route::put('/settings', [Api\SettingController::class, 'update']);
    Route::get('/settings/store', [Api\SettingController::class, 'store']);
    Route::put('/settings/store', [Api\SettingController::class, 'updateStore']);
    Route::put('/settings/store/domain', [Api\SettingController::class, 'updateDomain']);
    Route::post('/settings/store/domain/verify', [Api\SettingController::class, 'verifyDomain'])->middleware('throttle:auth');
    Route::post('/settings/store/test-email', [Api\SettingController::class, 'testEmail'])->middleware('throttle:auth');
    Route::post('/settings/logo', [Api\SettingController::class, 'logo']);
});
