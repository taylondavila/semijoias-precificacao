<?php

use App\Http\Controllers\Api;
use Illuminate\Support\Facades\Route;

Route::post('/register', [Api\AuthController::class, 'register'])->middleware('throttle:10,1');
Route::post('/login', [Api\AuthController::class, 'login'])->middleware('throttle:10,1');

Route::middleware('auth:sanctum')->group(function () {
    Route::get('/me', [Api\AuthController::class, 'me']);
    Route::post('/logout', [Api\AuthController::class, 'logout']);

    Route::apiResource('categories', Api\CategoryController::class)->parameters(['categories' => 'id']);
    Route::apiResource('units', Api\UnitController::class)->parameters(['units' => 'id']);
    Route::apiResource('suppliers', Api\SupplierController::class)->parameters(['suppliers' => 'id']);
    Route::apiResource('expenses', Api\ExpenseController::class)->parameters(['expenses' => 'id']);

    Route::apiResource('materials', Api\MaterialController::class);
    Route::post('/materials/{material}/photo', [Api\MaterialController::class, 'photo']);

    Route::apiResource('products', Api\ProductController::class);
    Route::post('/products/{product}/photo', [Api\ProductController::class, 'photo']);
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
    Route::post('/settings/logo', [Api\SettingController::class, 'logo']);
});
