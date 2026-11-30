<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Setting;
use App\Services\Store\StoreMail;
use App\Services\StoreContext;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

class SettingController extends Controller
{
    public function show()
    {
        return Setting::current();
    }

    public function update(Request $request)
    {
        $data = $request->validate([
            'store_name' => ['required', 'string', 'max:120'],
            'currency' => ['required', 'string', 'size:3'],
            'default_method' => ['required', Rule::in(['markup', 'margem'])],
            'default_rate' => ['required', 'numeric', 'min:0', $request->input('default_method') === 'margem' ? 'lt:100' : 'max:100000'],
            'default_expense_pct' => ['required', 'numeric', 'min:0', 'lt:100'],
            'expected_margin' => ['required', 'numeric', 'min:0', 'lt:100'],
        ]);
        $s = Setting::current();
        $s->update($data);

        return $s;
    }

    /** Configurações da loja virtual (faixa promocional, banner, WhatsApp, parcelas). */
    public function store(StoreContext $ctx)
    {
        $s = Setting::current();

        return ['store_enabled' => $s->store_enabled, 'config' => $ctx->config($s), 'payments' => $this->paymentsInfo(), 'emails' => $this->emailsInfo(), ...$this->storeAddress($s)];
    }

    /** Endereço da loja desta conta (/loja/{slug}). */
    private function storeAddress(Setting $s): array
    {
        return ['store_slug' => $s->ensureSlug(), 'store_url' => StoreContext::storeUrl($s)];
    }

    /** Só diz se as chaves existem; nunca devolve as chaves. */
    private function paymentsInfo(): array
    {
        $p = app(\App\Services\Payments\OrderPayments::class);

        return [
            'mercadopago' => $p->enabled(),
            'webhook_signature' => filled(config('services.mercadopago.webhook_secret')),
            'webhook_url' => $p->webhookUrl(),
        ];
    }

    private function emailsInfo(): array
    {
        return ['configured' => StoreMail::configured(), 'from' => StoreMail::configured() ? config('mail.from.address') : null];
    }

    /** Envia um e-mail de teste para quem está logada no painel. */
    public function testEmail(Request $request, StoreMail $mail)
    {
        abort_unless(StoreMail::configured(), 422, 'O envio de e-mails ainda não foi configurado no servidor (variáveis MAIL_ no Easypanel).');
        $error = $mail->test(Setting::current(), $request->user()->email);
        abort_if($error, 422, 'Não foi possível enviar: '.$error);

        return ['message' => 'E-mail de teste enviado para '.$request->user()->email.'.'];
    }

    public function updateStore(Request $request, StoreContext $ctx)
    {
        $data = $request->validate([
            'store_enabled' => ['required', 'boolean'],
            'config' => ['required', 'array'],
            'config.promo_messages' => ['array', 'max:4'],
            'config.promo_messages.*' => ['nullable', 'string', 'max:80'],
            'config.hero' => ['array'],
            'config.hero.title' => ['nullable', 'string', 'max:80'],
            'config.hero.highlight' => ['nullable', 'string', 'max:40'],
            'config.hero.subtitle' => ['nullable', 'string', 'max:160'],
            'config.hero.button_label' => ['nullable', 'string', 'max:30'],
            'config.hero.button_link' => ['nullable', 'string', 'max:200', 'regex:#^(/|https://)#'],
            'config.whatsapp' => ['nullable', 'string', 'regex:/^\+?[0-9 ()-]{10,20}$/'],
            'config.whatsapp_message' => ['nullable', 'string', 'max:200'],
            'config.free_shipping_min' => ['nullable', 'numeric', 'min:0'],
            'config.max_installments' => ['nullable', 'integer', 'min:1', 'max:12'],
            'config.min_installment' => ['nullable', 'numeric', 'min:0'],
            'config.delivery_estimate' => ['nullable', 'string', 'max:120'],
            'config.dispatch_time' => ['nullable', 'string', 'max:60'],
            'config.shipping_options' => ['array', 'max:6'],
            'config.shipping_options.*.name' => ['required', 'string', 'max:60'],
            'config.shipping_options.*.price' => ['required', 'numeric', 'min:0'],
            'config.shipping_options.*.days' => ['nullable', 'string', 'max:60'],
            'config.warranty' => ['nullable', 'string', 'max:255'],
            'config.contact_email' => ['nullable', 'email', 'max:120'],
            'config.instagram' => ['nullable', 'string', 'max:60'],
            'config.gift_wrap_price' => ['nullable', 'numeric', 'min:0', 'max:9999'],
            'config.pix_discount_pct' => ['nullable', 'numeric', 'min:0', 'max:50'],
            'config.payment_methods' => ['array', 'min:1'],
            'config.payment_methods.*' => ['in:pix,cartao,boleto'],
            'config.order_prefix' => ['nullable', 'string', 'max:10', 'regex:/^[A-Za-z0-9]+$/'],
            'config.order_expiry_hours' => ['nullable', 'integer', 'min:1', 'max:720'],
            'config.payment_instructions' => ['nullable', 'string', 'max:300'],
            'config.emails_enabled' => ['nullable', 'boolean'],
            'config.order_notify_email' => ['nullable', 'email', 'max:160'],
            'config.seo_title' => ['nullable', 'string', 'max:70'],
            'config.seo_description' => ['nullable', 'string', 'max:300'],
            'config.google_site_verification' => ['nullable', 'string', 'max:100', 'regex:/^[A-Za-z0-9_-]+$/'],
            'config.ga4_id' => ['nullable', 'string', 'regex:/^G-[A-Z0-9]{4,15}$/'],
            'config.meta_pixel_id' => ['nullable', 'string', 'regex:/^\\d{6,20}$/'],
            'store_slug' => ['sometimes', 'nullable', 'string', 'min:3', 'max:60', 'regex:/^[a-z0-9]+(-[a-z0-9]+)*$/',
                \Illuminate\Validation\Rule::notIn(Setting::RESERVED_SLUGS),
                \Illuminate\Validation\Rule::unique('settings', 'store_slug')->ignore(Setting::current()->id)],
        ], [
            'store_slug.regex' => 'Use só letras minúsculas, números e hífen (ex.: luxo-semi-joias).',
            'store_slug.unique' => 'Este endereço já é usado por outra loja.',
            'store_slug.not_in' => 'Este endereço é reservado. Escolha outro.',
            'config.google_site_verification.regex' => 'Cole só o código do Search Console (o valor de content="…").',
            'config.ga4_id.regex' => 'O ID do Google Analytics tem o formato G-XXXXXXXXXX.',
            'config.meta_pixel_id.regex' => 'O ID do Pixel tem só números.',
        ]);
        $cfg = array_intersect_key($data['config'], StoreContext::DEFAULTS);
        if (isset($cfg['whatsapp'])) {
            $cfg['whatsapp'] = preg_replace('/\D/', '', $cfg['whatsapp']);
        }
        if (isset($cfg['order_prefix'])) {
            $cfg['order_prefix'] = strtoupper($cfg['order_prefix']);
        }
        if (isset($cfg['promo_messages'])) {
            $cfg['promo_messages'] = array_values(array_filter($cfg['promo_messages'], fn ($m) => filled($m)));
        }
        $s = Setting::current();
        $s->update(['store_enabled' => $data['store_enabled'], 'store_config' => $cfg]);
        if (filled($data['store_slug'] ?? null) && $data['store_slug'] !== $s->store_slug) {
            $s->update(['store_slug' => $data['store_slug']]);
        }

        return ['store_enabled' => $s->store_enabled, 'config' => $ctx->config($s), 'payments' => $this->paymentsInfo(), 'emails' => $this->emailsInfo(), ...$this->storeAddress($s)];
    }

    public function logo(Request $request)
    {
        $request->validate(['logo' => ['required', 'image', 'max:2048']]);
        $s = Setting::current();
        if ($s->logo_path) {
            Storage::disk('public')->delete($s->logo_path);
        }
        $s->logo_path = $request->file('logo')->store('logos', 'public');
        $s->save();

        return $s;
    }
}
