<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Setting;
use App\Services\Store\CloudflareHostnames;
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

    /** Endereço da loja desta conta (/loja/{slug} ou o domínio próprio). */
    private function storeAddress(Setting $s): array
    {
        $main = StoreContext::mainHost();
        $cf = CloudflareHostnames::enabled();
        $ip = ! $cf && $main !== '' ? @gethostbyname($main) : null;

        return [
            'store_slug' => $s->ensureSlug(),
            'store_url' => StoreContext::storeUrl($s),
            'domain' => [
                'host' => $s->custom_domain,
                'verified' => $s->hasLiveDomain(),
                'verified_at' => $s->custom_domain_verified_at?->toIso8601String(),
                // Cloudflare for SaaS (HTTPS automático) ou domínio adicionado à mão no Easypanel
                'mode' => $cf ? 'cloudflare' : 'manual',
                // Para onde o DNS deve apontar
                'cname_target' => $cf ? CloudflareHostnames::target() : ($main ?: null),
                'ip' => $ip && $ip !== $main && filter_var($ip, FILTER_VALIDATE_IP) ? $ip : null,
            ],
        ];
    }

    /** Salva (ou remove) o domínio próprio da loja. Ele só vale depois de verificado. */
    public function updateDomain(Request $request, StoreContext $ctx)
    {
        $request->validate(['domain' => ['nullable', 'string', 'max:255']]);
        $s = Setting::current();
        $raw = trim((string) $request->input('domain'));
        if ($raw === '') {
            $this->forgetCloudflare($s);
            $s->update(['custom_domain' => null, 'custom_domain_token' => null, 'custom_domain_verified_at' => null, 'custom_domain_cf_id' => null]);

            return $this->store($ctx);
        }
        $host = StoreContext::normalizeHost($raw);
        $main = StoreContext::mainHost();
        $fail = fn (string $m) => throw \Illuminate\Validation\ValidationException::withMessages(['domain' => $m]);
        if ($host === null) {
            $fail('Digite só o domínio, por exemplo: www.sualoja.com.br');
        }
        $target = CloudflareHostnames::target();
        if ($host === $main || str_ends_with($host, '.easypanel.host') || ($main !== '' && str_ends_with($host, '.'.$main)) || ($target && $host === $target)) {
            $fail('Use um domínio seu, registrado por você (ex.: no Registro.br).');
        }
        $alt = str_starts_with($host, 'www.') ? substr($host, 4) : 'www.'.$host;
        if (Setting::withoutGlobalScopes()->whereIn('custom_domain', [$host, $alt])->whereKeyNot($s->id)->exists()) {
            $fail('Este domínio já está ligado a outra loja.');
        }
        if ($host !== $s->custom_domain) {
            $this->forgetCloudflare($s);
            $s->update(['custom_domain' => $host, 'custom_domain_token' => \Illuminate\Support\Str::random(40), 'custom_domain_verified_at' => null, 'custom_domain_cf_id' => null]);
        }
        // Com a Cloudflare for SaaS, o domínio já é cadastrado lá (ela emite o HTTPS sozinha).
        $warning = null;
        if (CloudflareHostnames::enabled() && ! $s->custom_domain_cf_id) {
            try {
                $s->update(['custom_domain_cf_id' => app(CloudflareHostnames::class)->create($host)['id'] ?? null]);
            } catch (\RuntimeException $e) {
                $warning = $e->getMessage().' Tente verificar de novo daqui a pouco.';
            }
        }

        return [...$this->store($ctx), ...($warning ? ['warning' => $warning] : [])];
    }

    /** Tira o domínio antigo da Cloudflare (se não der, ele só fica sem uso por lá). */
    private function forgetCloudflare(Setting $s): void
    {
        if (! $s->custom_domain_cf_id || ! CloudflareHostnames::enabled()) {
            return;
        }
        try {
            app(CloudflareHostnames::class)->delete($s->custom_domain_cf_id);
        } catch (\RuntimeException $e) {
            report($e);
        }
    }

    /** Confere se o domínio já chega até a loja e, se sim, passa a usá-lo como endereço oficial. */
    public function verifyDomain(StoreContext $ctx, \App\Services\Store\DomainVerifier $verifier)
    {
        $s = Setting::current();
        abort_unless(filled($s->custom_domain), 422, 'Cadastre o domínio primeiro.');
        abort_unless($s->store_enabled, 422, 'Ligue a loja virtual (Loja virtual ativa) antes de verificar o domínio.');
        $error = CloudflareHostnames::enabled() ? $verifier->checkCloudflare($s, app(CloudflareHostnames::class)) : $verifier->check($s);
        if ($error) {
            if ($s->custom_domain_verified_at) {
                // Continua valendo: uma falha momentânea não derruba o endereço da loja.
                return [...$this->store($ctx), 'warning' => $error];
            }
            abort(422, $error);
        }
        $s->update(['custom_domain_verified_at' => now()]);

        return $this->store($ctx);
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
