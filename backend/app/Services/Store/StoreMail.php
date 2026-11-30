<?php

namespace App\Services\Store;

use App\Mail\StoreEmail;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Setting;
use App\Models\User;
use App\Services\StoreContext;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Throwable;

use function Illuminate\Support\defer;

/**
 * E-mails da loja: confirmação e andamento do pedido para a cliente, aviso de
 * novo pedido para a loja e recuperação de senha. O envio acontece depois da
 * resposta (a cliente não espera o SMTP) e uma falha nunca derruba o pedido.
 */
class StoreMail
{
    public function __construct(private StoreContext $ctx) {}

    /** O servidor tem SMTP (ou outro serviço) configurado de verdade. */
    public static function configured(): bool
    {
        return ! in_array(config('mail.default'), ['log', 'array', null], true);
    }

    public static function publicUrl(string $path = ''): string
    {
        return rtrim((string) config('store.public_url'), '/').$path;
    }

    public static function orderUrl(Order $o): string
    {
        return StoreContext::storeUrl($o->user_id, '/pedido/'.rawurlencode($o->number).'?token='.$o->access_token);
    }

    private function store(Setting $s): array
    {
        $cfg = $this->ctx->config($s);

        return [
            'name' => $s->store_name ?: config('app.name'),
            'logo' => $s->logo_url,
            'url' => StoreContext::storeUrl($s),
            'contact_email' => $cfg['contact_email'],
            'whatsapp' => $cfg['whatsapp'],
            'instagram' => $cfg['instagram'],
            'emails_enabled' => (bool) ($cfg['emails_enabled'] ?? true),
            'notify' => $cfg['order_notify_email'],
        ];
    }

    private function settingsFor(int $ownerId): ?Setting
    {
        return Setting::withoutGlobalScopes()->where('user_id', $ownerId)->first();
    }

    private function send(string $to, string $subject, string $template, array $data, array $store): void
    {
        defer(function () use ($to, $subject, $template, $data, $store) {
            try {
                Mail::to($to)->send(new StoreEmail($subject, $template, $data, $store));
            } catch (Throwable $e) {
                Log::warning("Falha ao enviar e-mail '{$template}' para {$to}: ".$e->getMessage());
            }
        });
    }

    public function orderPlaced(Order $o): void
    {
        $s = $this->settingsFor($o->user_id);
        if (! $s) {
            return;
        }
        $store = $this->store($s);
        $o->loadMissing('items');
        if ($store['emails_enabled']) {
            $instructions = $o->payment_provider ? null : $this->ctx->config($s)['payment_instructions'];
            $this->send($o->customer_email, "Recebemos seu pedido {$o->number}", 'order-placed', ['order' => $o, 'url' => self::orderUrl($o), 'instructions' => $instructions], $store);
        }
        $notify = $store['notify'] ?: $s->user?->email;
        if ($notify) {
            $this->send($notify, "Novo pedido na loja: {$o->number} · R$ ".number_format((float) $o->total, 2, ',', '.'), 'order-admin', [
                'order' => $o, 'url' => self::publicUrl('/pedidos'),
            ], $store);
        }
    }

    /** Chamado depois de cada mudança de status do pedido. */
    public function statusChanged(Order $o, string $old, ?string $oldTracking): void
    {
        $s = $this->settingsFor($o->user_id);
        if (! $s) {
            return;
        }
        $store = $this->store($s);
        if (! $store['emails_enabled']) {
            return;
        }
        $o->loadMissing('items');
        $data = ['order' => $o, 'url' => self::orderUrl($o)];
        $wasPaid = in_array($old, Order::PAID, true);

        if ($o->status === 'pago' && ! $wasPaid) {
            $this->send($o->customer_email, "Pagamento aprovado · pedido {$o->number}", 'order-paid', $data, $store);
        } elseif ($o->status === 'enviado' && ($old !== 'enviado' || ($o->tracking_code && $o->tracking_code !== $oldTracking))) {
            $this->send($o->customer_email, "Seu pedido {$o->number} foi enviado", 'order-shipped', $data, $store);
        } elseif ($o->status === 'cancelado' && $old !== 'cancelado') {
            $this->send($o->customer_email, "Pedido {$o->number} cancelado", 'order-cancelled', $data, $store);
        }
    }

    public function passwordReset(Customer $c, string $token): void
    {
        $s = $this->settingsFor($c->user_id);
        if (! $s) {
            return;
        }
        $url = StoreContext::storeUrl($s, '/conta/redefinir?'.http_build_query(['email' => $c->email, 'token' => $token]));
        $this->send($c->email, 'Redefinir sua senha', 'password-reset', ['customer' => $c, 'url' => $url], $this->store($s));
    }

    /** Link para criar nova senha do painel (usuário do sistema, não cliente da loja). */
    public function panelPasswordReset(User $u, string $token): void
    {
        $s = $this->settingsFor($u->id);
        $store = $s ? $this->store($s) : ['name' => config('app.name'), 'logo' => null, 'url' => self::publicUrl('/'), 'contact_email' => null, 'whatsapp' => null, 'instagram' => null, 'emails_enabled' => true, 'notify' => null];
        $url = self::publicUrl('/?'.http_build_query(['redefinir' => $token, 'email' => $u->email]));
        $this->send($u->email, 'Redefinir sua senha do sistema', 'password-reset', ['customer' => $u, 'url' => $url, 'panel' => true], $store);
    }

    /** Teste do SMTP pelo painel: envia na hora e devolve o erro, se houver. */
    public function test(Setting $s, string $to): ?string
    {
        try {
            Mail::to($to)->send(new StoreEmail('Teste de e-mail da loja', 'test', [], $this->store($s)));

            return null;
        } catch (Throwable $e) {
            return $e->getMessage();
        }
    }
}
