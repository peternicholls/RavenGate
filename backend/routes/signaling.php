<?php

use App\Http\Controllers\Signaling\LeaveController;
use App\Http\Controllers\Signaling\MessageController;
use App\Http\Controllers\Signaling\PollController;
use App\Http\Controllers\Signaling\StreamController;
use App\Http\Middleware\RequireNamedShare;
use Illuminate\Support\Facades\Route;

/*
| The session authenticates the cookie-bound bearer grant. These endpoints require
| the grant on every request and do not accept cookie authentication alone.
*/
Route::post('signal/messages', MessageController::class);

Route::middleware(RequireNamedShare::class)->group(function () {
    Route::get('signal/stream', StreamController::class);
    Route::get('signal/poll', PollController::class);
    Route::post('signal/leave', LeaveController::class);
});
