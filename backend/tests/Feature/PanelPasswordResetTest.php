<?php

namespace Tests\Feature;

use App\Mail\StoreEmail;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\TestCase;

class PanelPasswordResetTest extends TestCase
{
    use RefreshDatabase;

    public function test_esqueci_senha_envia_link_e_redefine(): void
    {
        Mail::fake();
        $u = User::factory()->create(['email' => 'dona@loja.com', 'password' => 'antiga123']);

        $this->postJson('/api/forgot', ['email' => 'Dona@Loja.com'])->assertOk()->assertJsonStructure(['message']);
        $this->postJson('/api/forgot', ['email' => 'ninguem@loja.com'])->assertOk();
        Mail::assertSent(StoreEmail::class, fn ($m) => $m->hasTo('dona@loja.com') && $m->template === 'password-reset');
        Mail::assertSentCount(1);

        // Troca o hash por um token conhecido para simular o clique no link.
        $token = Str::random(64);
        DB::table('password_reset_tokens')->where('email', 'dona@loja.com')->update(['token' => hash('sha256', $token)]);

        $this->postJson('/api/reset', ['email' => 'dona@loja.com', 'token' => Str::random(64), 'password' => 'nova12345', 'password_confirmation' => 'nova12345'])
            ->assertStatus(422)->assertJsonValidationErrors('token');
        $r = $this->postJson('/api/reset', ['email' => 'dona@loja.com', 'token' => $token, 'password' => 'nova12345', 'password_confirmation' => 'nova12345'])->assertOk();
        $this->assertNotEmpty($r->json('token'));
        $this->postJson('/api/login', ['email' => 'dona@loja.com', 'password' => 'nova12345'])->assertOk();
        // O link só vale uma vez.
        $this->postJson('/api/reset', ['email' => 'dona@loja.com', 'token' => $token, 'password' => 'outra12345', 'password_confirmation' => 'outra12345'])->assertStatus(422);
    }
}
