<?php

namespace App\Http\Controllers\Store;

use App\Http\Controllers\Controller;
use App\Http\Middleware\AuthenticateCustomer;
use App\Models\Customer;
use App\Models\CustomerAddress;
use App\Models\Order;
use App\Services\Store\Checkout;
use App\Services\Store\OrderPresenter;
use App\Services\Store\StoreMail;
use App\Services\StoreContext;
use App\Support\Cpf;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

/** Conta da cliente na loja: cadastro, login, dados, endereços e pedidos. */
class AccountController extends Controller
{
    private const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

    public function __construct(private StoreContext $store, private OrderPresenter $presenter) {}

    private function customer(Request $request): Customer
    {
        return $request->attributes->get('customer');
    }

    private function issue(Customer $c): array
    {
        $c->forceFill(['last_login_at' => now()])->saveQuietly();
        $token = $c->createToken('loja', ['customer'], now()->addDays(AuthenticateCustomer::TOKEN_DAYS));

        return ['token' => $token->plainTextToken, 'customer' => $this->profile($c)];
    }

    private function profile(Customer $c): array
    {
        return [
            'name' => $c->name, 'email' => $c->email, 'cpf' => $c->cpf, 'phone' => $c->phone,
            'birth_date' => $c->birth_date?->format('Y-m-d'), 'marketing_opt_in' => $c->marketing_opt_in,
            'created_at' => $c->created_at?->toIso8601String(),
            'addresses' => $c->addresses()->get()->map(fn (CustomerAddress $a) => $a->only([
                'id', 'label', 'recipient', 'cep', 'street', 'number', 'complement', 'district', 'city', 'state', 'is_default',
            ]))->all(),
            'orders_count' => $c->orders()->count(),
        ];
    }

    public function register(Request $request)
    {
        $ownerId = $this->store->ownerId();
        $data = $request->validate([
            'name' => ['required', 'string', 'min:5', 'max:120', 'regex:/\S+\s+\S+/'],
            'email' => ['required', 'email', 'max:160', Rule::unique('customers', 'email')->where('user_id', $ownerId)],
            'password' => ['required', 'confirmed', Password::min(8)->letters()->numbers()],
            'marketing_opt_in' => ['nullable', 'boolean'],
            'order_number' => ['nullable', 'string', 'max:30'],
            'order_token' => ['nullable', 'string', 'max:64'],
        ], [
            'name.regex' => 'Informe nome e sobrenome.',
            'email.unique' => 'Já existe uma conta com este e-mail. Entre com a sua senha.',
        ]);
        $data['email'] = mb_strtolower(trim($data['email']));
        if (Customer::withoutGlobalScopes()->where('user_id', $ownerId)->where('email', $data['email'])->exists()) {
            throw ValidationException::withMessages(['email' => 'Já existe uma conta com este e-mail. Entre com a sua senha.']);
        }

        $c = new Customer([
            'name' => $data['name'], 'email' => $data['email'], 'password' => $data['password'],
            'marketing_opt_in' => (bool) ($data['marketing_opt_in'] ?? false),
        ]);
        $c->user_id = $ownerId;

        // Cadastro feito a partir da página do pedido: vincula aquele pedido (quem tem o token é quem comprou).
        $order = null;
        if (filled($data['order_number'] ?? null) && filled($data['order_token'] ?? null)) {
            $order = Order::withoutGlobalScopes()->where('user_id', $ownerId)->where('number', $data['order_number'])->whereNull('customer_id')->first();
            if (! $order || ! hash_equals($order->access_token, $data['order_token'])) {
                $order = null;
            }
        }
        if ($order) {
            $c->cpf = $order->customer_cpf;
            $c->phone = $order->customer_phone;
        }
        $c->save();
        if ($order) {
            $order->forceFill(['customer_id' => $c->id])->save();
            $cep = preg_replace('/\D/', '', $order->cep);
            $c->addresses()->create([
                'cep' => substr($cep, 0, 5).'-'.substr($cep, 5), 'street' => $order->street, 'number' => $order->address_number, 'complement' => $order->complement,
                'district' => $order->district, 'city' => $order->city, 'state' => $order->state, 'is_default' => true,
            ]);
        }

        return response()->json($this->issue($c), 201);
    }

    public function login(Request $request)
    {
        $data = $request->validate(['email' => ['required', 'email'], 'password' => ['required', 'string', 'max:200']]);
        $c = Customer::withoutGlobalScopes()->where('user_id', $this->store->ownerId())->where('email', mb_strtolower(trim($data['email'])))->first();
        if (! $c || ! Hash::check($data['password'], $c->password)) {
            throw ValidationException::withMessages(['email' => 'E-mail ou senha incorretos.']);
        }

        return $this->issue($c);
    }

    /** Esqueci minha senha: a resposta é sempre a mesma, exista a conta ou não. */
    public function forgot(Request $request, StoreMail $mail)
    {
        $data = $request->validate(['email' => ['required', 'email', 'max:160']]);
        $c = Customer::withoutGlobalScopes()->where('user_id', $this->store->ownerId())->where('email', mb_strtolower(trim($data['email'])))->first();
        if ($c) {
            $recent = DB::table('customer_password_resets')->where('customer_id', $c->id)->where('created_at', '>', now()->subMinute())->exists();
            if (! $recent) {
                $token = Str::random(64);
                DB::table('customer_password_resets')->updateOrInsert(['customer_id' => $c->id], ['token_hash' => hash('sha256', $token), 'created_at' => now()]);
                $mail->passwordReset($c, $token);
            }
        }

        return ['message' => 'Se houver uma conta com este e-mail, enviamos um link para criar uma nova senha. Confira também a caixa de spam.'];
    }

    public function reset(Request $request)
    {
        $data = $request->validate([
            'email' => ['required', 'email', 'max:160'],
            'token' => ['required', 'string', 'size:64'],
            'password' => ['required', 'confirmed', Password::min(8)->letters()->numbers()],
        ]);
        $c = Customer::withoutGlobalScopes()->where('user_id', $this->store->ownerId())->where('email', mb_strtolower(trim($data['email'])))->first();
        $row = $c ? DB::table('customer_password_resets')->where('customer_id', $c->id)->first() : null;
        if (! $row || ! hash_equals($row->token_hash, hash('sha256', $data['token'])) || now()->subMinutes(60)->gt($row->created_at)) {
            throw ValidationException::withMessages(['token' => 'Este link expirou ou já foi usado. Peça um novo.']);
        }
        DB::table('customer_password_resets')->where('customer_id', $c->id)->delete();
        $c->forceFill(['password' => $data['password']])->save();
        $c->tokens()->delete();

        return $this->issue($c);
    }

    public function me(Request $request)
    {
        return $this->profile($this->customer($request));
    }

    public function update(Request $request)
    {
        $c = $this->customer($request);
        $data = $request->validate([
            'name' => ['required', 'string', 'min:5', 'max:120', 'regex:/\S+\s+\S+/'],
            'email' => ['required', 'email', 'max:160', Rule::unique('customers', 'email')->where('user_id', $c->user_id)->ignore($c->id)],
            'current_password' => ['nullable', 'string', 'max:200'],
            'cpf' => ['nullable', 'string', function ($attr, $value, $fail) {
                if (filled($value) && ! Cpf::valid($value)) {
                    $fail('CPF inválido.');
                }
            }],
            'phone' => ['nullable', 'string', 'regex:/^\(?\d{2}\)?\s?9?\d{4}-?\d{4}$/'],
            'birth_date' => ['nullable', 'date', 'before:today', 'after:1900-01-01'],
            'marketing_opt_in' => ['nullable', 'boolean'],
        ], ['name.regex' => 'Informe nome e sobrenome.', 'phone.regex' => 'Telefone inválido. Use DDD + número.', 'email.unique' => 'Este e-mail já está em uso.']);

        $email = mb_strtolower(trim($data['email']));
        if ($email !== $c->email && ! Hash::check((string) ($data['current_password'] ?? ''), $c->password)) {
            throw ValidationException::withMessages(['current_password' => 'Para trocar o e-mail, confirme a sua senha atual.']);
        }
        $c->fill([
            'name' => $data['name'], 'email' => $email,
            'cpf' => filled($data['cpf'] ?? null) ? preg_replace('/\D/', '', $data['cpf']) : null,
            'phone' => filled($data['phone'] ?? null) ? preg_replace('/\D/', '', $data['phone']) : null,
            'birth_date' => $data['birth_date'] ?? null,
            'marketing_opt_in' => (bool) ($data['marketing_opt_in'] ?? false),
        ])->save();

        return $this->profile($c);
    }

    public function password(Request $request)
    {
        $c = $this->customer($request);
        $data = $request->validate([
            'current_password' => ['required', 'string', 'max:200'],
            'password' => ['required', 'confirmed', Password::min(8)->letters()->numbers()],
        ]);
        if (! Hash::check($data['current_password'], $c->password)) {
            throw ValidationException::withMessages(['current_password' => 'Senha atual incorreta.']);
        }
        $c->forceFill(['password' => $data['password']])->save();
        // Sai dos outros aparelhos.
        $c->tokens()->where('id', '!=', $c->currentAccessToken()->id)->delete();

        return response()->noContent();
    }

    public function logout(Request $request)
    {
        $this->customer($request)->currentAccessToken()->delete();

        return response()->noContent();
    }

    /** LGPD: a cliente pode excluir a conta. Os pedidos ficam com a loja (obrigação fiscal), sem vínculo com a conta. */
    public function destroy(Request $request)
    {
        $c = $this->customer($request);
        $request->validate(['password' => ['required', 'string', 'max:200']]);
        if (! Hash::check($request->input('password'), $c->password)) {
            throw ValidationException::withMessages(['password' => 'Senha incorreta.']);
        }
        $c->tokens()->delete();
        $c->delete();

        return response()->noContent();
    }

    public function orders(Request $request)
    {
        $c = $this->customer($request);
        Checkout::expireStale($c->user_id);
        $page = Order::withoutGlobalScopes()->with('items')->where('user_id', $c->user_id)->where('customer_id', $c->id)
            ->latest('id')->paginate(10);

        return [
            'data' => $page->getCollection()->map(fn (Order $o) => [
                'number' => $o->number, 'token' => $o->access_token, 'created_at' => $o->created_at?->toIso8601String(),
                'status' => $o->status, 'status_label' => $o->status_label, 'total' => $o->total,
                'payment_label' => $o->payment_label, 'tracking_code' => $o->tracking_code,
                'items_count' => (int) $o->items->sum('quantity'),
                'images' => $o->items->pluck('image')->filter()->take(3)->values(),
                'items' => $o->items->take(3)->pluck('name'),
            ])->all(),
            'current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total(),
        ];
    }

    public function order(Request $request, string $number)
    {
        $c = $this->customer($request);
        Checkout::expireStale($c->user_id);
        $o = Order::withoutGlobalScopes()->with('items')->where('user_id', $c->user_id)->where('customer_id', $c->id)
            ->where('number', $number)->firstOrFail();

        return [...$this->presenter->present($o), 'token' => $o->access_token];
    }

    private function addressRules(): array
    {
        return [
            'label' => ['nullable', 'string', 'max:40'],
            'recipient' => ['nullable', 'string', 'max:120'],
            'cep' => ['required', 'string', 'regex:/^\d{5}-?\d{3}$/'],
            'street' => ['required', 'string', 'max:160'],
            'number' => ['required', 'string', 'max:20'],
            'complement' => ['nullable', 'string', 'max:80'],
            'district' => ['required', 'string', 'max:80'],
            'city' => ['required', 'string', 'max:80'],
            'state' => ['required', 'string', Rule::in([...self::UFS, ...array_map('strtolower', self::UFS)])],
            'is_default' => ['nullable', 'boolean'],
        ];
    }

    private function normalizeAddress(array $d): array
    {
        $cep = preg_replace('/\D/', '', $d['cep']);

        return [...$d, 'cep' => substr($cep, 0, 5).'-'.substr($cep, 5), 'state' => mb_strtoupper($d['state']), 'is_default' => (bool) ($d['is_default'] ?? false)];
    }

    public function storeAddress(Request $request)
    {
        $c = $this->customer($request);
        abort_if($c->addresses()->count() >= 10, 422, 'Você pode salvar até 10 endereços.');
        $d = $this->normalizeAddress($request->validate($this->addressRules(), ['cep.regex' => 'CEP inválido.']));
        $d['is_default'] = $d['is_default'] || $c->addresses()->doesntExist();
        $a = $c->addresses()->create($d);
        $this->keepSingleDefault($c, $a);

        return response()->json($this->profile($c), 201);
    }

    public function updateAddress(Request $request, int $id)
    {
        $c = $this->customer($request);
        $a = $c->addresses()->findOrFail($id);
        $d = $this->normalizeAddress($request->validate($this->addressRules(), ['cep.regex' => 'CEP inválido.']));
        $d['is_default'] = $d['is_default'] || $a->is_default;
        $a->update($d);
        $this->keepSingleDefault($c, $a);

        return $this->profile($c);
    }

    public function destroyAddress(Request $request, int $id)
    {
        $c = $this->customer($request);
        $a = $c->addresses()->findOrFail($id);
        $a->delete();
        if ($a->is_default) {
            $c->addresses()->first()?->update(['is_default' => true]);
        }

        return $this->profile($c);
    }

    private function keepSingleDefault(Customer $c, CustomerAddress $a): void
    {
        if ($a->is_default) {
            CustomerAddress::where('customer_id', $c->id)->where('id', '!=', $a->id)->update(['is_default' => false]);
        }
    }
}
