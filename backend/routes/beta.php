<?php

use App\Http\Controllers\Beta\ShareController;
use Illuminate\Support\Facades\Route;

// Included from web.php, so these routes use encrypted sessions and CSRF protection.
Route::prefix('api/shares')->controller(ShareController::class)->group(function () {
    Route::get('/', 'index');
    Route::post('/', 'create');
    Route::post('/join', 'join');
    Route::get('/{share}', 'show');
    Route::post('/{share}/grant', 'grant');
    Route::post('/{share}/action', 'action');
    Route::post('/{share}/gate', 'gate');
});
