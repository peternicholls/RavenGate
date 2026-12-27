<?php

use App\Http\Controllers\Identity\IdentityController;
use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return view('welcome');
});

Route::get('/api/session', [IdentityController::class, 'session'])->name('identity.session');
Route::get('/auth/login/{provider}', [IdentityController::class, 'login'])
    ->whereIn('provider', ['email', 'register', 'apple', 'google'])->middleware('throttle:30,1');
Route::get('/auth/callback', [IdentityController::class, 'callback'])->middleware('throttle:60,1');
Route::post('/api/logout', [IdentityController::class, 'logout']);

if (is_file(__DIR__.'/beta.php')) {
    require __DIR__.'/beta.php';
}
