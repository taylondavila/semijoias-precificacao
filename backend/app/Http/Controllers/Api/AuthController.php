<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\AccountSetup;
use App\Services\Store\StoreMail;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function register(Request $request, AccountSetup $setup)
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:190', 'unique:users,email'],
            'password' => ['required', 'confirmed', Password::min(8)],
            'device_name' => ['nullable', 'string', 'max:100'],
        ]);
        $user = User::create($data);
        Auth::setUser($user);
        $setup->run($user);

        return response()->json([
            'token' => $user->createToken($data['device_name'] ?? 'web')->plainTextToken,
            'user' => $user,
        ], 201);
    }

    public function login(Request $request)
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
            'device_name' => ['nullable', 'string', 'max:100'],
        ]);
        $user = User::where('email', $data['email'])->first();
        if (! $user || ! Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages(['email' => 'E-mail ou senha incorretos.']);
        }

        return ['token' => $user->createToken($data['device_name'] ?? 'web')->plainTextToken, 'user' => $user];
    }

    /** Esqueci minha senha do painel: manda um link válido por 60 minutos. A resposta é a mesma exista ou não a conta. */
    public function forgot(Request $request, StoreMail $mail)
    {
        $data = $request->validate(['email' => ['required', 'email', 'max:190']]);
        $user = User::whereRaw('lower(email) = ?', [mb_strtolower(trim($data['email']))])->first();
        if ($user) {
            $recent = DB::table('password_reset_tokens')->where('email', $user->email)->where('created_at', '>', now()->subMinute())->exists();
            if (! $recent) {
                $token = Str::random(64);
                DB::table('password_reset_tokens')->updateOrInsert(['email' => $user->email], ['token' => hash('sha256', $token), 'created_at' => now()]);
                $mail->panelPasswordReset($user, $token);
            }
        }

        return ['message' => 'Se houver uma conta com este e-mail, enviamos um link para criar uma nova senha. Confira também a caixa de spam.'];
    }

    public function reset(Request $request)
    {
        $data = $request->validate([
            'email' => ['required', 'email', 'max:190'],
            'token' => ['required', 'string', 'size:64'],
            'password' => ['required', 'confirmed', Password::min(8)],
        ]);
        $user = User::whereRaw('lower(email) = ?', [mb_strtolower(trim($data['email']))])->first();
        $row = $user ? DB::table('password_reset_tokens')->where('email', $user->email)->first() : null;
        if (! $row || ! hash_equals($row->token, hash('sha256', $data['token'])) || now()->subMinutes(60)->gt($row->created_at)) {
            throw ValidationException::withMessages(['token' => 'Este link expirou ou já foi usado. Peça um novo.']);
        }
        DB::table('password_reset_tokens')->where('email', $user->email)->delete();
        $user->forceFill(['password' => $data['password']])->save();
        $user->tokens()->delete();

        return ['token' => $user->createToken('web')->plainTextToken, 'user' => $user];
    }

    public function me(Request $request)
    {
        return $request->user();
    }

    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()?->delete();

        return response()->noContent();
    }
}
