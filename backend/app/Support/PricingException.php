<?php

namespace App\Support;

use Illuminate\Http\JsonResponse;
use RuntimeException;

class PricingException extends RuntimeException
{
    public function render(): JsonResponse
    {
        return response()->json(['message' => $this->getMessage(), 'errors' => ['pricing' => [$this->getMessage()]]], 422);
    }
}
