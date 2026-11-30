import { routerLink, storeHref } from '../base';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, NavLink, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Icon } from '../Icon';
import type { IconName } from '../icons-data';
import type { StoreConfig } from '../api';
import { accountApi, useCustomer, useCustomerOrder, useCustomerOrders, type AddressInput, type CustomerAddress, type CustomerProfile } from '../account';
import { brl, cpfValid, maskCep, maskCpf, maskPhone, onlyDigits, UFS, whatsappLink } from '../format';
import { useSeo } from '../seo';
import { CEP_NOT_FOUND, lookupCep } from '../cep';
import { api, ApiError, customerTokenStore } from '../../lib/api';
import { dateBR, OrderDetails, PaymentBox } from './Order';

const dayBR = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
const firstName = (n: string) => n.trim().split(/\s+/)[0];

/** Erros do servidor por campo + mensagem geral. */
function useErrors() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const fail = (ex: unknown) => {
    if (ex instanceof ApiError) {
      setErrors(Object.fromEntries(Object.entries(ex.errors).map(([k, v]) => [k, v[0]])));
      setMsg(Object.keys(ex.errors).length ? '' : ex.message);
    } else setMsg('Não foi possível agora. Tente de novo.');
  };
  const reset = () => {
    setErrors({});
    setMsg('');
  };
  return { errors, msg, fail, reset, setErrors };
}

function Field({ label, error, children, className = '' }: { label: string; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`lj-campo ${error ? 'is-erro' : ''} ${className}`}>
      <span>{label}</span>
      {children}
      {error && <small className="lj-erro">{error}</small>}
    </label>
  );
}

function PasswordInput({ value, onChange, autoComplete, id }: { value: string; onChange: (v: string) => void; autoComplete: string; id?: string }) {
  const [show, setShow] = useState(false);
  return (
    <span className="lj-senha">
      <input id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} maxLength={200} />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Esconder senha' : 'Mostrar senha'}>{show ? 'Ocultar' : 'Mostrar'}</button>
    </span>
  );
}

function Crumbs({ title }: { title: string }) {
  return (
    <nav className="lj-trilha" aria-label="Você está em">
      <Link to="/"><Icon name="home" /> Início</Link>
      <Icon name="chevron-right" className="lj-trilha__sep" />
      <strong>{title}</strong>
    </nav>
  );
}

// ---------------------------------------------------------------- Entrar / Criar conta

function safeBack(v: string | null) {
  return v && v.startsWith('/') && !v.startsWith('//') ? routerLink(v) : '/conta';
}

function AuthScreen({ cfg }: { cfg?: StoreConfig }) {
  const { login, register } = useCustomer();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const back = safeBack(sp.get('voltar'));
  const [tab, setTab] = useState<'entrar' | 'cadastrar'>(sp.get('aba') === 'cadastrar' ? 'cadastrar' : 'entrar');
  const [busy, setBusy] = useState(false);
  const [l, setL] = useState({ email: '', password: '' });
  const [r, setR] = useState({ name: '', email: '', password: '', password_confirmation: '', marketing_opt_in: false });
  const le = useErrors();
  const re = useErrors();
  const [forgot, setForgot] = useState(false);

  const doLogin = async (e: FormEvent) => {
    e.preventDefault();
    le.reset();
    setBusy(true);
    try {
      await login(l.email, l.password);
      nav(back, { replace: true });
    } catch (ex) {
      le.fail(ex);
    } finally {
      setBusy(false);
    }
  };
  const doRegister = async (e: FormEvent) => {
    e.preventDefault();
    re.reset();
    const local: Record<string, string> = {};
    if (!/\S+\s+\S+/.test(r.name.trim())) local.name = 'Informe nome e sobrenome.';
    if (r.password.length < 8 || !/[a-zA-Z]/.test(r.password) || !/\d/.test(r.password)) local.password = 'Use pelo menos 8 caracteres, com letras e números.';
    if (r.password !== r.password_confirmation) local.password_confirmation = 'As senhas não conferem.';
    if (Object.keys(local).length) return re.setErrors(local);
    setBusy(true);
    try {
      await register(r);
      nav(back, { replace: true });
    } catch (ex) {
      re.fail(ex);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="lj-pagina lj-conta-auth">
      <Crumbs title="Minha Conta" />
      <div className="lj-conta-auth__grade">
        <section className={`lj-conta-card ${tab === 'entrar' ? 'is-on' : ''}`} aria-labelledby="t-entrar">
          <h2 id="t-entrar"><Icon name="user" /> Já sou cliente</h2>
          <form onSubmit={doLogin} className="lj-ck-campos" noValidate>
            <Field label="E-mail" error={le.errors.email}><input type="email" value={l.email} onChange={(e) => setL({ ...l, email: e.target.value.trim() })} autoComplete="email" required /></Field>
            <Field label="Senha" error={le.errors.password}><PasswordInput value={l.password} onChange={(v) => setL({ ...l, password: v })} autoComplete="current-password" /></Field>
            {le.msg && <p className="lj-erro">{le.msg}</p>}
            <button className="lj-btn-vinho" disabled={busy || !l.email || !l.password}>{busy && tab === 'entrar' ? 'Entrando…' : 'Entrar'}</button>
            <button type="button" className="lj-conta-auth__esqueci" onClick={() => setForgot((v) => !v)}>Esqueci minha senha</button>
          </form>
          {forgot && <ForgotPassword cfg={cfg} initialEmail={l.email} />}
          <button type="button" className="lj-conta-auth__troca" onClick={() => setTab('cadastrar')}>Ainda não tenho conta</button>
        </section>

        <section className={`lj-conta-card ${tab === 'cadastrar' ? 'is-on' : ''}`} aria-labelledby="t-cadastrar">
          <h2 id="t-cadastrar"><Icon name="sparkle" /> Criar minha conta</h2>
          <ul className="lj-conta-auth__vantagens">
            <li><Icon name="check" /> Compras mais rápidas, com seus dados e endereços salvos</li>
            <li><Icon name="check" /> Todos os seus pedidos e o rastreio num só lugar</li>
          </ul>
          <form onSubmit={doRegister} className="lj-ck-campos" noValidate>
            <Field label="Nome completo" error={re.errors.name}><input value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} autoComplete="name" maxLength={120} /></Field>
            <Field label="E-mail" error={re.errors.email}><input type="email" value={r.email} onChange={(e) => setR({ ...r, email: e.target.value.trim() })} autoComplete="email" maxLength={160} /></Field>
            <Field label="Senha" error={re.errors.password}><PasswordInput value={r.password} onChange={(v) => setR({ ...r, password: v })} autoComplete="new-password" /></Field>
            <Field label="Confirme a senha" error={re.errors.password_confirmation}><PasswordInput value={r.password_confirmation} onChange={(v) => setR({ ...r, password_confirmation: v })} autoComplete="new-password" /></Field>
            <label className="lj-check">
              <input type="checkbox" checked={r.marketing_opt_in} onChange={(e) => setR({ ...r, marketing_opt_in: e.target.checked })} />
              <span>Quero receber novidades e promoções da {cfg?.store_name ?? 'loja'}.</span>
            </label>
            {re.msg && <p className="lj-erro">{re.msg}</p>}
            <button className="lj-btn-ouro" disabled={busy}>{busy && tab === 'cadastrar' ? 'Criando…' : 'Criar conta'}</button>
            <p className="lj-conta-auth__nota">Ao criar a conta você concorda com os <Link to="/termos">Termos de Uso</Link> e a <Link to="/privacidade">Política de Privacidade</Link>.</p>
          </form>
          <button type="button" className="lj-conta-auth__troca" onClick={() => setTab('entrar')}>Já tenho conta</button>
        </section>
      </div>
    </div>
  );
}

function ForgotPassword({ cfg, initialEmail }: { cfg?: StoreConfig; initialEmail: string }) {
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const e = useErrors();
  const wa = whatsappLink(cfg?.whatsapp, 'Olá! Preciso de ajuda para entrar na minha conta da loja.');
  if (cfg && !cfg.emails) {
    return (
      <div className="lj-conta-esqueci">
        <p>Para recuperar o acesso, fale com a gente{wa ? <> pelo <a href={wa} target="_blank" rel="noopener noreferrer">WhatsApp</a></> : cfg.contact_email ? <> pelo e-mail <a href={`mailto:${cfg.contact_email}`}>{cfg.contact_email}</a></> : ''}.</p>
      </div>
    );
  }
  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    e.reset();
    setBusy(true);
    try {
      setDone((await api.post<{ message: string }>('/store/account/forgot', { email })).message);
    } catch (ex) {
      e.fail(ex);
    } finally {
      setBusy(false);
    }
  };
  if (done) return <div className="lj-conta-esqueci"><p><Icon name="mail" /> {done}</p></div>;
  return (
    <form className="lj-conta-esqueci" onSubmit={submit} noValidate>
      <p>Informe o e-mail da sua conta e enviaremos um link para criar uma nova senha.</p>
      <Field label="E-mail" error={e.errors.email}><input type="email" value={email} onChange={(x) => setEmail(x.target.value.trim())} autoComplete="email" /></Field>
      {e.msg && <p className="lj-erro">{e.msg}</p>}
      <button className="lj-btn-contorno" disabled={busy || !email}>{busy ? 'Enviando…' : 'Enviar link'}</button>
    </form>
  );
}

/** Página do link do e-mail: cria a nova senha e já entra na conta. */
export function ResetPassword() {
  const cfg = useOutletContext<StoreConfig | undefined>();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const email = sp.get('email') ?? '';
  const token = sp.get('token') ?? '';
  const [f, setF] = useState({ password: '', password_confirmation: '' });
  const [busy, setBusy] = useState(false);
  const e = useErrors();
  useSeo(cfg ? `Nova senha | ${cfg.store_name}` : undefined);
  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    e.reset();
    if (f.password !== f.password_confirmation) return e.setErrors({ password_confirmation: 'As senhas não conferem.' });
    setBusy(true);
    try {
      const r = await api.post<{ token: string; customer: CustomerProfile }>('/store/account/reset', { email, token, ...f });
      customerTokenStore.set(r.token);
      qc.setQueryData(['store', 'account'], r.customer);
      window.location.replace(storeHref('/conta'));
    } catch (ex) {
      e.fail(ex);
      setBusy(false);
    }
  };
  return (
    <div className="lj-pagina lj-conta-auth">
      <Crumbs title="Nova senha" />
      <div className="lj-conta-auth__grade lj-conta-auth__grade--um">
        <section className="lj-conta-card is-on">
          <h2><Icon name="lock" /> Criar nova senha</h2>
          {!email || !token ? (
            <>
              <p>Este link está incompleto. Peça um novo na tela de entrar.</p>
              <button type="button" className="lj-btn-vinho" onClick={() => nav('/conta')}>Ir para entrar</button>
            </>
          ) : (
            <form onSubmit={submit} className="lj-ck-campos" noValidate>
              <p className="lj-conta-auth__nota">Conta: <strong>{email}</strong></p>
              <Field label="Nova senha" error={e.errors.password}><PasswordInput value={f.password} onChange={(v) => setF({ ...f, password: v })} autoComplete="new-password" /></Field>
              <Field label="Confirme a nova senha" error={e.errors.password_confirmation}><PasswordInput value={f.password_confirmation} onChange={(v) => setF({ ...f, password_confirmation: v })} autoComplete="new-password" /></Field>
              <small className="lj-conta__nota">Pelo menos 8 caracteres, com letras e números.</small>
              {(e.errors.token || e.msg) && (
                <p className="lj-erro">{e.errors.token ?? e.msg} {e.errors.token && <Link to="/conta">Pedir novo link</Link>}</p>
              )}
              <button className="lj-btn-vinho" disabled={busy || !f.password}>{busy ? 'Salvando…' : 'Salvar e entrar'}</button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Área logada

const TABS: { slug: string; label: string; icon: IconName }[] = [
  { slug: 'pedidos', label: 'Meus Pedidos', icon: 'box' },
  { slug: 'dados', label: 'Meus Dados', icon: 'user' },
  { slug: 'enderecos', label: 'Endereços', icon: 'pin' },
  { slug: 'seguranca', label: 'Senha e Segurança', icon: 'lock' },
];

export default function Account() {
  const cfg = useOutletContext<StoreConfig | undefined>();
  const { customer, loading, logout } = useCustomer();
  const { aba = 'pedidos', numero } = useParams();
  const nav = useNavigate();
  useSeo(cfg ? `Minha Conta | ${cfg.store_name}` : undefined);

  if (loading) return <div className="lj-pagina"><p className="lj-ck-carregando">Carregando sua conta…</p></div>;
  if (!customer) {
    if (numero) return <Navigate to="/conta" replace />;
    return <AuthScreen cfg={cfg} />;
  }
  const current = numero ? 'pedidos' : aba;
  if (!TABS.some((t) => t.slug === current)) return <Navigate to="/conta" replace />;

  return (
    <div className="lj-pagina">
      <Crumbs title="Minha Conta" />
      <div className="lj-conta">
        <aside className="lj-conta__menu">
          <div className="lj-conta__ola">
            <span className="lj-conta__avatar" aria-hidden>{firstName(customer.name).charAt(0).toUpperCase()}</span>
            <span><span>Olá, <strong>{firstName(customer.name)}</strong></span><small>{customer.email}</small></span>
          </div>
          <nav aria-label="Minha conta">
            {TABS.map((t) => (
              <NavLink key={t.slug} to={t.slug === 'pedidos' ? '/conta' : `/conta/${t.slug}`} end={t.slug !== 'pedidos'}
                className={() => (current === t.slug ? 'is-on' : '')}>
                <Icon name={t.icon} /> {t.label}
              </NavLink>
            ))}
            <Link to="/favoritos"><Icon name="heart" /> Favoritos</Link>
            <button type="button" onClick={async () => { await logout(); nav('/'); }}><Icon name="logout" /> Sair</button>
          </nav>
        </aside>
        <section className="lj-conta__corpo">
          {numero ? <OrderView numero={numero} /> : current === 'pedidos' ? <Orders />
            : current === 'dados' ? <Profile c={customer} /> : current === 'enderecos' ? <Addresses c={customer} /> : <Security />}
        </section>
      </div>
    </div>
  );
}

function Orders() {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useCustomerOrders(page, true);
  return (
    <>
      <h1 className="lj-conta__titulo">Meus Pedidos</h1>
      {isLoading && <p>Carregando…</p>}
      {data && !data.data.length && (
        <div className="lj-conta-vazio">
          <Icon name="box" />
          <p>Você ainda não fez pedidos com esta conta.</p>
          <Link to="/produtos" className="lj-btn-vinho">Conhecer as peças</Link>
        </div>
      )}
      <ul className="lj-conta-pedidos">
        {data?.data.map((o) => (
          <li key={o.number}>
            <Link to={`/conta/pedidos/${encodeURIComponent(o.number)}`}>
              <span className="lj-conta-pedidos__fotos">
                {o.images.length ? o.images.map((src, i) => <img key={i} src={src} alt="" loading="lazy" />) : <span className="lj-ck-resumo__sem" />}
              </span>
              <span className="lj-conta-pedidos__info">
                <strong>#{o.number}</strong>
                <small>{dayBR(o.created_at)} · {o.items_count} {o.items_count === 1 ? 'peça' : 'peças'} · {o.payment_label}</small>
                <small className="lj-conta-pedidos__nomes">{o.items.join(', ')}</small>
              </span>
              <span className="lj-conta-pedidos__fim">
                <em className={`lj-status lj-status--${o.status}`}>{o.status_label}</em>
                <b>{brl(o.total)}</b>
              </span>
              <Icon name="chevron-right" className="lj-conta-pedidos__seta" />
            </Link>
          </li>
        ))}
      </ul>
      {data && data.last_page > 1 && (
        <div className="lj-paginas">
          {Array.from({ length: data.last_page }, (_, i) => i + 1).map((n) => (
            <button key={n} type="button" className={n === page ? 'is-on' : ''} onClick={() => setPage(n)}>{n}</button>
          ))}
        </div>
      )}
    </>
  );
}

function OrderView({ numero }: { numero: string }) {
  const qc = useQueryClient();
  const { data: o, isLoading, error } = useCustomerOrder(numero, true);
  return (
    <>
      <Link to="/conta" className="lj-conta__voltar"><Icon name="chevron-left" /> Meus pedidos</Link>
      {isLoading && <p>Carregando…</p>}
      {error && <p className="lj-erro">Pedido não encontrado nesta conta.</p>}
      {o && (
        <>
          <PaymentBox o={o} token={o.token} onUpdate={(n) => qc.setQueryData(['store', 'account-order', numero], { ...n, token: o.token })} />
          {!o.payment && o.status === 'aguardando_pagamento' && o.payment_instructions && <p className="lj-ck-dica">{o.payment_instructions}</p>}
          <OrderDetails o={{ ...o, payment_instructions: null }} />
          {o.expires_at && <p className="lj-conta__nota">A reserva das peças vale até {dateBR(o.expires_at)}.</p>}
        </>
      )}
    </>
  );
}

function Profile({ c }: { c: CustomerProfile }) {
  const { setProfile } = useCustomer();
  const [f, setF] = useState({
    name: c.name, email: c.email, cpf: c.cpf ? maskCpf(c.cpf) : '', phone: c.phone ? maskPhone(c.phone) : '',
    birth_date: c.birth_date ?? '', marketing_opt_in: c.marketing_opt_in, current_password: '',
  });
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(false);
  const e = useErrors();
  const emailChanged = f.email.trim().toLowerCase() !== c.email;
  const save = async (ev: FormEvent) => {
    ev.preventDefault();
    e.reset();
    setOk(false);
    if (f.cpf && !cpfValid(f.cpf)) return e.setErrors({ cpf: 'CPF inválido.' });
    setBusy(true);
    try {
      const p = await accountApi.update({ ...f, birth_date: f.birth_date || null, current_password: emailChanged ? f.current_password : null });
      setProfile(p);
      setF((s) => ({ ...s, current_password: '' }));
      setOk(true);
    } catch (ex) {
      e.fail(ex);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <h1 className="lj-conta__titulo">Meus Dados</h1>
      <form className="lj-ck-campos lj-ck-campos--2 lj-conta-form" onSubmit={save} noValidate>
        <Field label="Nome completo" error={e.errors.name} className="lj-col-2"><input value={f.name} onChange={(x) => setF({ ...f, name: x.target.value })} autoComplete="name" maxLength={120} /></Field>
        <Field label="E-mail" error={e.errors.email} className="lj-col-2"><input type="email" value={f.email} onChange={(x) => setF({ ...f, email: x.target.value.trim() })} autoComplete="email" maxLength={160} /></Field>
        {emailChanged && (
          <Field label="Senha atual (para trocar o e-mail)" error={e.errors.current_password} className="lj-col-2">
            <PasswordInput value={f.current_password} onChange={(v) => setF({ ...f, current_password: v })} autoComplete="current-password" />
          </Field>
        )}
        <Field label="CPF" error={e.errors.cpf}><input value={f.cpf} onChange={(x) => setF({ ...f, cpf: maskCpf(x.target.value) })} inputMode="numeric" placeholder="000.000.000-00" /></Field>
        <Field label="Telefone / WhatsApp" error={e.errors.phone}><input value={f.phone} onChange={(x) => setF({ ...f, phone: maskPhone(x.target.value) })} inputMode="tel" autoComplete="tel-national" placeholder="(31) 9 9999-9999" /></Field>
        <Field label="Data de nascimento" error={e.errors.birth_date}><input type="date" value={f.birth_date} onChange={(x) => setF({ ...f, birth_date: x.target.value })} autoComplete="bday" /></Field>
        <span />
        <label className="lj-check lj-col-2">
          <input type="checkbox" checked={f.marketing_opt_in} onChange={(x) => setF({ ...f, marketing_opt_in: x.target.checked })} />
          <span>Quero receber novidades, promoções e lançamentos.</span>
        </label>
        {e.msg && <p className="lj-erro lj-col-2">{e.msg}</p>}
        <div className="lj-conta-form__acoes lj-col-2">
          <button className="lj-btn-vinho" disabled={busy}>{busy ? 'Salvando…' : 'Salvar alterações'}</button>
          {ok && <span className="lj-verde"><Icon name="check" /> Dados atualizados</span>}
        </div>
      </form>
    </>
  );
}

const EMPTY_ADDR: AddressInput = { label: '', recipient: '', cep: '', street: '', number: '', complement: '', district: '', city: '', state: '', is_default: false };

function Addresses({ c }: { c: CustomerProfile }) {
  const { setProfile } = useCustomer();
  const [editing, setEditing] = useState<CustomerAddress | 'novo' | null>(null);
  const [busy, setBusy] = useState(0);
  const act = async (id: number, fn: () => Promise<CustomerProfile>) => {
    setBusy(id);
    try {
      setProfile(await fn());
    } finally {
      setBusy(0);
    }
  };
  return (
    <>
      <h1 className="lj-conta__titulo">Endereços</h1>
      {editing ? (
        <AddressForm initial={editing === 'novo' ? EMPTY_ADDR : editing} id={editing === 'novo' ? null : editing.id}
          onDone={(p) => { if (p) setProfile(p); setEditing(null); }} />
      ) : (
        <>
          {!c.addresses.length && <p className="lj-conta__nota">Nenhum endereço salvo ainda. Ao comprar logada, o endereço da entrega é salvo aqui.</p>}
          <ul className="lj-conta-enderecos">
            {c.addresses.map((a) => (
              <li key={a.id} className={a.is_default ? 'is-padrao' : ''}>
                <Icon name="pin" />
                <span>
                  <strong>{a.label || (a.is_default ? 'Endereço principal' : 'Endereço')}{a.is_default && <em>Principal</em>}</strong>
                  {a.recipient && <small>Para: {a.recipient}</small>}
                  <small>{a.street}, {a.number}{a.complement ? ` – ${a.complement}` : ''}</small>
                  <small>{a.district} · {a.city}/{a.state} · CEP {a.cep}</small>
                </span>
                <span className="lj-conta-enderecos__acoes">
                  <button type="button" onClick={() => setEditing(a)}>Editar</button>
                  {!a.is_default && <button type="button" disabled={busy === a.id} onClick={() => act(a.id, () => accountApi.updateAddress(a.id, { ...a, is_default: true }))}>Tornar principal</button>}
                  <button type="button" disabled={busy === a.id} onClick={() => { if (confirm('Remover este endereço?')) void act(a.id, () => accountApi.removeAddress(a.id)); }}>Remover</button>
                </span>
              </li>
            ))}
          </ul>
          {c.addresses.length < 10 && <button type="button" className="lj-btn-contorno lj-conta__novo" onClick={() => setEditing('novo')}><Icon name="plus" /> Adicionar endereço</button>}
        </>
      )}
    </>
  );
}

function AddressForm({ initial, id, onDone }: { initial: AddressInput; id: number | null; onDone: (p: CustomerProfile | null) => void }) {
  const [f, setF] = useState<AddressInput>({ ...initial, label: initial.label ?? '', recipient: initial.recipient ?? '', complement: initial.complement ?? '' });
  const [busy, setBusy] = useState(false);
  const e = useErrors();
  const set = (k: keyof AddressInput, v: string | boolean) => setF((s) => ({ ...s, [k]: v }));
  const [cepBusy, setCepBusy] = useState(false);
  const [cepErr, setCepErr] = useState('');
  const lastCep = useRef('');
  const cep = async (raw: string) => {
    const v = maskCep(raw);
    set('cep', v);
    setCepErr('');
    const d = onlyDigits(v);
    lastCep.current = d;
    if (d.length !== 8) return setCepBusy(false);
    setCepBusy(true);
    const r = await lookupCep(d);
    if (lastCep.current !== d) return; // já digitou outro CEP
    setCepBusy(false);
    if (r === 'nao-encontrado') setCepErr(CEP_NOT_FOUND);
    else if (r) {
      setF((s) => ({ ...s, street: r.street, district: r.district, city: r.city, state: r.state }));
      setTimeout(() => document.getElementById(r.street ? 'conta-numero' : 'conta-rua')?.focus(), 0);
    }
  };
  const save = async (ev: FormEvent) => {
    ev.preventDefault();
    e.reset();
    setBusy(true);
    try {
      onDone(await (id ? accountApi.updateAddress(id, f) : accountApi.addAddress(f)));
    } catch (ex) {
      e.fail(ex);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="lj-ck-campos lj-ck-campos--2 lj-conta-form" onSubmit={save} noValidate>
      <Field label="Nome do endereço (opcional)"><input value={f.label ?? ''} onChange={(x) => set('label', x.target.value)} placeholder="Casa, Trabalho…" maxLength={40} /></Field>
      <Field label="Quem recebe (opcional)"><input value={f.recipient ?? ''} onChange={(x) => set('recipient', x.target.value)} maxLength={120} /></Field>
      <Field label="CEP" error={e.errors.cep || cepErr}>
        <span className="lj-campo__ico lj-campo__ico--fim">
          <input value={f.cep} onChange={(x) => void cep(x.target.value)} inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" />
          <Icon name={cepBusy ? 'sparkle' : 'search'} />
        </span>
      </Field>
      <span />
      <Field label="Endereço" error={e.errors.street} className="lj-col-2"><input id="conta-rua" value={f.street} onChange={(x) => set('street', x.target.value)} autoComplete="address-line1" maxLength={160} /></Field>
      <Field label="Número" error={e.errors.number}><input id="conta-numero" value={f.number} onChange={(x) => set('number', x.target.value)} maxLength={20} /></Field>
      <Field label="Complemento"><input value={f.complement ?? ''} onChange={(x) => set('complement', x.target.value)} autoComplete="address-line2" maxLength={80} /></Field>
      <Field label="Bairro" error={e.errors.district}><input value={f.district} onChange={(x) => set('district', x.target.value)} maxLength={80} /></Field>
      <Field label="Cidade" error={e.errors.city}><input value={f.city} onChange={(x) => set('city', x.target.value)} autoComplete="address-level2" maxLength={80} /></Field>
      <Field label="UF" error={e.errors.state}>
        <select value={f.state} onChange={(x) => set('state', x.target.value)} autoComplete="address-level1">
          <option value="">—</option>
          {UFS.map((u) => <option key={u}>{u}</option>)}
        </select>
      </Field>
      <label className="lj-check lj-col-2">
        <input type="checkbox" checked={!!f.is_default} onChange={(x) => set('is_default', x.target.checked)} />
        <span>Usar como endereço principal</span>
      </label>
      {e.msg && <p className="lj-erro lj-col-2">{e.msg}</p>}
      <div className="lj-conta-form__acoes lj-col-2">
        <button className="lj-btn-vinho" disabled={busy}>{busy ? 'Salvando…' : 'Salvar endereço'}</button>
        <button type="button" className="lj-btn-contorno" onClick={() => onDone(null)}>Cancelar</button>
      </div>
    </form>
  );
}

function Security() {
  const { logout } = useCustomer();
  const nav = useNavigate();
  const [f, setF] = useState({ current_password: '', password: '', password_confirmation: '' });
  const [del, setDel] = useState('');
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(false);
  const e = useErrors();
  const d = useErrors();
  const save = async (ev: FormEvent) => {
    ev.preventDefault();
    e.reset();
    setOk(false);
    if (f.password !== f.password_confirmation) return e.setErrors({ password_confirmation: 'As senhas não conferem.' });
    setBusy(true);
    try {
      await accountApi.password(f);
      setF({ current_password: '', password: '', password_confirmation: '' });
      setOk(true);
    } catch (ex) {
      e.fail(ex);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (ev: FormEvent) => {
    ev.preventDefault();
    d.reset();
    if (!confirm('Excluir a sua conta? Esta ação não pode ser desfeita.')) return;
    setBusy(true);
    try {
      await accountApi.destroy(del);
      await logout().catch(() => {});
      nav('/', { replace: true });
    } catch (ex) {
      d.fail(ex);
      setBusy(false);
    }
  };
  return (
    <>
      <h1 className="lj-conta__titulo">Senha e Segurança</h1>
      <form className="lj-ck-campos lj-conta-form lj-conta-form--estreito" onSubmit={save} noValidate>
        <Field label="Senha atual" error={e.errors.current_password}><PasswordInput value={f.current_password} onChange={(v) => setF({ ...f, current_password: v })} autoComplete="current-password" /></Field>
        <Field label="Nova senha" error={e.errors.password}><PasswordInput value={f.password} onChange={(v) => setF({ ...f, password: v })} autoComplete="new-password" /></Field>
        <Field label="Confirme a nova senha" error={e.errors.password_confirmation}><PasswordInput value={f.password_confirmation} onChange={(v) => setF({ ...f, password_confirmation: v })} autoComplete="new-password" /></Field>
        <small className="lj-conta__nota">Pelo menos 8 caracteres, com letras e números. Ao trocar a senha, saímos da sua conta nos outros aparelhos.</small>
        {e.msg && <p className="lj-erro">{e.msg}</p>}
        <div className="lj-conta-form__acoes">
          <button className="lj-btn-vinho" disabled={busy || !f.current_password || !f.password}>Trocar senha</button>
          {ok && <span className="lj-verde"><Icon name="check" /> Senha alterada</span>}
        </div>
      </form>

      <details className="lj-conta-excluir">
        <summary>Excluir minha conta</summary>
        <p>Seus dados de cadastro e endereços são apagados. Os pedidos já feitos continuam registrados na loja, como exige a lei, mas deixam de ficar ligados a uma conta.</p>
        <form onSubmit={remove} className="lj-ck-campos lj-conta-form--estreito" noValidate>
          <Field label="Confirme com a sua senha" error={d.errors.password}><PasswordInput value={del} onChange={setDel} autoComplete="current-password" /></Field>
          {d.msg && <p className="lj-erro">{d.msg}</p>}
          <button className="lj-btn-contorno lj-btn-perigo" disabled={busy || !del}>Excluir conta</button>
        </form>
      </details>
    </>
  );
}
