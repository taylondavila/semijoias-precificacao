import { useState, type FormEvent } from 'react';
import { Gem } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { ErrorBox, Field, Input, fieldError } from '../components/ui';

export default function Login() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [f, setF] = useState({ name: '', email: '', password: '', password_confirmation: '' });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'login') await login(f.email, f.password);
      else await register(f.name, f.email, f.password, f.password_confirmation);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-full lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-gradient-to-br from-sand-100 via-ivory to-gold-300/40 p-12 lg:flex">
        <div className="flex items-center gap-3 text-gold-700">
          <Gem /> <span className="font-serif text-xl">Semi Joias</span>
        </div>
        <div>
          <h1 className="font-serif text-5xl font-semibold leading-tight">Saiba exatamente quanto custa, quanto cobrar e quanto lucra.</h1>
          <p className="mt-4 max-w-md text-muted">Custos de materiais, montagem de peças, precificação por markup ou margem, estoque e relatórios em um só lugar.</p>
        </div>
        <div className="text-xs text-muted">Valores em Real Brasileiro (BRL)</div>
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6">
          <div className="text-center">
            <div className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-gold-300/25 text-gold-600 lg:hidden">
              <Gem />
            </div>
            <h2 className="text-3xl font-semibold">{mode === 'login' ? 'Entrar' : 'Criar conta'}</h2>
          </div>
          {mode === 'register' && (
            <Field label="Nome da loja ou seu nome" error={fieldError(error, 'name')}>
              <Input value={f.name} onChange={set('name')} required autoComplete="name" />
            </Field>
          )}
          <Field label="E-mail" error={fieldError(error, 'email')}>
            <Input type="email" value={f.email} onChange={set('email')} required autoComplete="email" />
          </Field>
          <Field label="Senha" error={fieldError(error, 'password')}>
            <Input type="password" value={f.password} onChange={set('password')} required autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          </Field>
          {mode === 'register' && (
            <Field label="Confirmar senha">
              <Input type="password" value={f.password_confirmation} onChange={set('password_confirmation')} required autoComplete="new-password" />
            </Field>
          )}
          {error && !fieldError(error, 'email') && !fieldError(error, 'password') ? <ErrorBox error={error} /> : null}
          <button className="btn-primary w-full" disabled={busy}>
            {busy ? 'Aguarde…' : mode === 'login' ? 'Entrar' : 'Criar conta'}
          </button>
          <button type="button" className="btn-ghost w-full text-sm" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(null); }}>
            {mode === 'login' ? 'Ainda não tem conta? Cadastre-se' : 'Já tenho conta'}
          </button>
        </form>
      </div>
    </div>
  );
}
