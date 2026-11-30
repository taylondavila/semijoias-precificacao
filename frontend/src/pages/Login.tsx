import { useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, Calculator, ChartColumn, ChartPie, Eye, EyeOff, Layers, Lock, Mail, Package, User as UserIcon } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { ErrorBox, fieldError } from '../components/ui';
import swoosh from '../assets/login-swoosh.webp';
import joias from '../assets/login-joias.webp';
import tecido from '../assets/login-tecido.webp';
import logo from '../assets/login-logo.webp';
import './login.css';

type Mode = 'login' | 'register' | 'forgot' | 'reset';

const FEATURES = [
  { icon: Layers, label: ['Cálculo', 'Automático'] },
  { icon: ChartColumn, label: ['Margem', 'de Lucro'] },
  { icon: Package, label: ['Controle', 'de Estoque'] },
  { icon: ChartPie, label: ['Relatórios', 'Gerenciais'] },
];

/** Link do e-mail "Esqueci minha senha": /?redefinir=<token>&email=<email> */
function resetParams() {
  const q = new URLSearchParams(window.location.search);
  const token = q.get('redefinir');
  return token ? { token, email: q.get('email') ?? '' } : null;
}

export default function Login() {
  const { login, register, resetPassword } = useAuth();
  const [reset] = useState(resetParams);
  const [mode, setMode] = useState<Mode>(reset ? 'reset' : 'login');
  const [f, setF] = useState({ name: '', email: reset?.email ?? '', password: '', password_confirmation: '' });
  const [remember, setRemember] = useState(false);
  const [show, setShow] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const go = (m: Mode) => {
    setMode(m);
    setError(null);
    setNotice(null);
    setShow(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'login') await login(f.email, f.password, remember);
      else if (mode === 'register') await register(f.name, f.email, f.password, f.password_confirmation);
      else if (mode === 'forgot') setNotice((await api.post<{ message: string }>('/forgot', { email: f.email })).message);
      else if (reset) {
        await resetPassword(f.email, reset.token, f.password, f.password_confirmation);
        window.history.replaceState(null, '', '/');
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const title = { login: 'Entrar', register: 'Criar conta', forgot: 'Esqueci minha senha', reset: 'Criar nova senha' }[mode];
  const subtitle = {
    login: 'Acesse o sistema e gerencie seu negócio',
    register: 'Comece a precificar suas peças em minutos',
    forgot: 'Informe seu e-mail e enviaremos um link para criar uma nova senha',
    reset: 'Escolha uma nova senha para acessar o sistema',
  }[mode];
  const cta = { login: 'Entrar', register: 'Criar conta', forgot: 'Enviar link', reset: 'Salvar nova senha' }[mode];
  const shownFields = ['name', 'email', 'password', 'password_confirmation'];
  const loose = error && !shownFields.some((k) => fieldError(error, k));

  const pwd = (key: 'password' | 'password_confirmation', label: string, placeholder: string, autoComplete: string) => (
    <LgField label={label} error={fieldError(error, key)}>
      <Lock className="lg-input__ico" />
      <input className="lg-input" type={show ? 'text' : 'password'} value={f[key]} onChange={set(key)} placeholder={placeholder} required autoComplete={autoComplete} />
      {key === 'password' && (
        <button type="button" className="lg-input__eye" onClick={() => setShow(!show)} aria-label={show ? 'Ocultar senha' : 'Mostrar senha'}>
          {show ? <Eye /> : <EyeOff />}
        </button>
      )}
    </LgField>
  );

  return (
    <div className="lg">
      <img className="lg-art lg-art--swoosh" src={swoosh} alt="Luxo Semi Joias" />
      <img className="lg-art lg-art--tecido" src={tecido} alt="" aria-hidden />
      <img className="lg-art lg-art--joias" src={joias} alt="" aria-hidden />
      <svg className="lg-art lg-art--br" viewBox="0 0 600 330" preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id="lg-wine" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#8a1236" />
            <stop offset="1" stopColor="#5e0420" />
          </linearGradient>
          <linearGradient id="lg-gold" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#f7dc9c" stopOpacity="0" />
            <stop offset=".35" stopColor="#e2b569" />
            <stop offset=".7" stopColor="#b8822f" />
            <stop offset="1" stopColor="#f3d28c" />
          </linearGradient>
        </defs>
        <path d="M0 330 C 190 300 330 240 430 160 C 500 104 560 60 600 40 L600 330 Z" fill="url(#lg-wine)" />
        <path d="M0 330 C 190 300 330 240 430 160 C 500 104 560 60 600 40" fill="none" stroke="url(#lg-gold)" strokeWidth="5" />
      </svg>

      <section className="lg-hero">
        <span className="lg-badge">
          <Calculator /> Sistema de Precificação
        </span>
        <h1 className="lg-h1">
          Saiba exatamente quanto custa, quanto cobrar e <em>quanto lucra</em>.
        </h1>
        <p className="lg-lead">Controle de materiais, análise de custos, formação de preços, margem de lucro e relatórios completos para o seu negócio de semi joias.</p>
        <div className="lg-rule" />
        <ul className="lg-features">
          {FEATURES.map(({ icon: Icon, label }) => (
            <li key={label[0]}>
              <Icon />
              <span>
                {label[0]}
                <br />
                {label[1]}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <form className="lg-card" onSubmit={submit}>
        <img className="lg-card__logo" src={logo} alt="Luxo Semi Joias" />
        <h2 className="lg-card__title">{title}</h2>
        <p className="lg-card__sub">{subtitle}</p>

        {notice ? (
          <div className="lg-notice">
            <Mail /> {notice}
          </div>
        ) : (
          <>
            {mode === 'register' && (
              <LgField label="Nome da loja ou seu nome" error={fieldError(error, 'name')}>
                <UserIcon className="lg-input__ico" />
                <input className="lg-input" value={f.name} onChange={set('name')} placeholder="Digite seu nome" required autoComplete="name" />
              </LgField>
            )}
            {mode !== 'reset' && (
              <LgField label="E-mail" error={fieldError(error, 'email')}>
                <Mail className="lg-input__ico" />
                <input className="lg-input" type="email" value={f.email} onChange={set('email')} placeholder="Digite seu e-mail" required autoComplete="email" />
              </LgField>
            )}
            {mode === 'login' && pwd('password', 'Senha', 'Digite sua senha', 'current-password')}
            {(mode === 'register' || mode === 'reset') && (
              <>
                {pwd('password', mode === 'reset' ? 'Nova senha' : 'Senha', 'Mínimo de 8 caracteres', 'new-password')}
                {pwd('password_confirmation', 'Confirmar senha', 'Repita a senha', 'new-password')}
              </>
            )}

            {mode === 'login' && (
              <div className="lg-row">
                <label className="lg-check">
                  <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                  <span>Lembrar meu acesso</span>
                </label>
                <button type="button" className="lg-link" onClick={() => go('forgot')}>
                  Esqueci minha senha
                </button>
              </div>
            )}

            {(loose || fieldError(error, 'token')) && <ErrorBox error={error} />}

            <button className="lg-btn" disabled={busy}>
              <ArrowRight /> {busy ? 'Aguarde…' : cta}
            </button>
          </>
        )}

        <div className="lg-foot">
          {mode === 'login' ? (
            <>
              Ainda não tem uma conta?
              <button type="button" className="lg-foot__cta" onClick={() => go('register')}>
                Cadastre-se <ArrowRight />
              </button>
            </>
          ) : (
            <>
              {mode === 'register' ? 'Já tem uma conta?' : 'Lembrou a senha?'}
              <button
                type="button"
                className="lg-foot__cta"
                onClick={() => {
                  if (mode === 'reset') window.history.replaceState(null, '', '/');
                  go('login');
                }}
              >
                Entrar <ArrowRight />
              </button>
            </>
          )}
        </div>
      </form>
    </div>
  );
}

function LgField({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <label className="lg-field">
      <span className="lg-field__label">{label}</span>
      <span className="lg-field__box">{children}</span>
      {error && <span className="lg-field__err">{error}</span>}
    </label>
  );
}
