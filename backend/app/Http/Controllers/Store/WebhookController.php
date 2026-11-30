<?php

namespace App\Http\Controllers\Store;

use App\Http\Controllers\Controller;
use App\Services\Payments\MercadoPago;
use App\Services\Payments\OrderPayments;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Throwable;

/** Notificações do Mercado Pago. O corpo só diz qual pagamento mudou; o status vem da API. */
class WebhookController extends Controller
{
    public function mercadoPago(Request $request, MercadoPago $mp, OrderPayments $payments)
    {
        $type = $request->input('type') ?? $request->query('type') ?? $request->query('topic');
        $id = (string) ($request->input('data.id') ?? $request->query('data_id') ?? $request->query('data.id') ?? $request->query('id') ?? '');
        if ($type !== 'payment' || ! preg_match('/^\d{1,20}$/', $id)) {
            return response()->json(['ok' => true]); // outros tópicos (ex.: merchant_order) são ignorados
        }
        $sigId = (string) ($request->query('data_id') ?? $request->query('data.id') ?? $id);
        if (! $mp->validSignature($request->header('x-signature'), $request->header('x-request-id'), $sigId)) {
            Log::warning('Mercado Pago: webhook com assinatura inválida', ['payment' => $id]);

            return response()->json(['message' => 'Assinatura inválida.'], 401);
        }
        if (! $payments->enabled()) {
            return response()->json(['ok' => true]);
        }
        try {
            $payments->sync($id);
        } catch (Throwable $e) {
            Log::error('Mercado Pago: falha ao processar webhook', ['payment' => $id, 'error' => $e->getMessage()]);

            return response()->json(['message' => 'Tente novamente.'], 500); // o Mercado Pago reenvia
        }

        return response()->json(['ok' => true]);
    }
}
