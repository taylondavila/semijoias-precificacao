import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Icon } from '../Icon';
import type { IconName } from '../icons-data';
import { placeOrder, useStoreConfig, type CartQuote, type PaymentMethod, type StoreConfig } from '../api';
import { useCart, useCartQuote } from '../cart';
import { useCustomer, type CustomerAddress } from '../account';
import { CEP_NOT_FOUND, lookupCep as findCep } from '../cep';
import { brl, cpfValid, maskCep, maskCpf, maskPhone, onlyDigits, UFS } from '../format';
import { useSeo } from '../seo';
import { skey, storeHref } from '../base';
import { trackBeginCheckout } from '../analytics';
import { Logo } from '../Shell';
import { ApiError } from '../../lib/api';
import { Issues } from './Cart';

export const STEPS = [
  { slug: 'identificacao', label: 'Identificação' },
  { slug: 'endereco', label: 'Endereço' },
  { slug: 'entrega', label: 'Entrega' },
  { slug: 'pagamento', label: 'Pagamento' },
  { slug: 'revisao', label: 'Revisão' },
] as const;


export interface CheckoutForm {
  name: string; email: string; cpf: string; phone: string; marketing_opt_in: boolean;
  street: string; number: string; complement: string; district: string; city: string; state: string;
}
const EMPTY: CheckoutForm = { name: '', email: '', cpf: '', phone: '', marketing_opt_in: false, street: '', number: '', complement: '', district: '', city: '', state: '' };
const FORM_KEY = skey('lj_checkout_form');

function loadForm(): CheckoutForm {
  try {
    return { ...EMPTY, ...JSON.parse(sessionStorage.getItem(FORM_KEY) ?? '{}') };
  } catch {
    return EMPTY;
  }
}

function Field({ label, error, required, children, className = '' }: { label: string; error?: string; required?: boolean; children: ReactNode; className?: string }) {
  return (
    <label className={`lj-campo ${error ? 'is-erro' : ''} ${className}`}>
      <span>{label}{required && <i aria-hidden> *</i>}</span>
      {children}
      {error && <small className="lj-erro">{error}</small>}
    </label>
  );
}

export function Stepper({ current }: { current: number }) {
  return (
    <ol className="lj-passos" aria-label="Etapas do checkout">
      {STEPS.map((s, i) => (
        <li key={s.slug} className={i < current ? 'is-feito' : i === current ? 'is-atual' : ''} aria-current={i === current ? 'step' : undefined}>
          <span className="lj-passos__bola">{i < current ? <Icon name="check" /> : i + 1}</span>
          <span className="lj-passos__nome">{s.label}</span>
        </li>
      ))}
    </ol>
  );
}

export function CheckoutHeader({ cfg }: { cfg?: StoreConfig }) {
  return (
    <header className="lj-ck-cab">
      <Logo cfg={cfg} />
      <div className="lj-ck-cab__seguro">
        <Icon name="lock" />
        <span><strong>Checkout Seguro</strong>Seus dados protegidos</span>
      </div>
    </header>
  );
}

function Summary({ q }: { q?: CartQuote }) {
  if (!q) return <aside className="lj-ck-resumo"><h2><Icon name="lock" /> Resumo do Pedido</h2><p>Carregando…</p></aside>;
  return (
    <aside className="lj-ck-resumo">
      <h2><Icon name="box" /> Resumo do Pedido</h2>
      <ul className="lj-ck-resumo__itens">
        {q.items.map((i) => (
          <li key={i.id}>
            {i.image ? <img src={i.image} alt="" /> : <span className="lj-ck-resumo__sem" />}
            <span><strong>{i.name}</strong><small>Qtd: {i.quantity}{i.preorder ? ' · sob encomenda' : ''}</small></span>
            <b>{brl(i.total)}</b>
          </li>
        ))}
      </ul>
      <Totals q={q} />
      <ul className="lj-ck-selos">
        <li><Icon name="shield" /> Compra 100% Segura</li>
        <li><Icon name="lock" /> Dados criptografados</li>
      </ul>
    </aside>
  );
}

export function Totals({ q, label = 'Total' }: { q: CartQuote; label?: string }) {
  const ship = q.shipping.selected;
  return (
    <>
      <dl className="lj-ck-totais">
        <dt>Subtotal</dt><dd>{brl(q.subtotal)}</dd>
        {q.coupon?.valid && (<><dt>Desconto ({q.coupon.code})</dt><dd className="lj-verde">– {brl(q.discount)}</dd></>)}
        {q.gift_wrap.selected && (<><dt>Embalagem para presente</dt><dd>{brl(q.gift_wrap.price)}</dd></>)}
        <dt>Frete{ship ? ` (${ship.name.split(/\s[–-]\s/)[0]})` : ''}</dt>
        <dd>{ship ? (ship.free ? <span className="lj-verde">Grátis</span> : brl(ship.price)) : '—'}</dd>
        {Number(q.payment.discount) > 0 && (<><dt>Desconto no Pix ({q.payment.pix_discount_pct}%)</dt><dd className="lj-verde">– {brl(q.payment.discount)}</dd></>)}
      </dl>
      <div className="lj-ck-total"><span>{label}</span><strong>{brl(q.total)}</strong></div>
    </>
  );
}

function StepCard({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return (
    <section className="lj-ck-cartao">
      <h1 className="lj-ck-cartao__titulo"><Icon name={icon} /> {title}</h1>
      {children}
    </section>
  );
}

function Nav({ back, next, label, busy, icon = 'arrow-right' }: { back?: () => void; next: () => void; label: string; busy?: boolean; icon?: IconName }) {
  return (
    <div className="lj-ck-nav">
      {back && <button type="button" className="lj-btn-contorno lj-ck-voltar" aria-label="Voltar" onClick={back}><Icon name="arrow-right" className="lj-inverte" /></button>}
      <button type="button" className="lj-btn-vinho lj-ck-avancar" onClick={next} disabled={busy}>
        {busy ? 'Aguarde…' : label} <Icon name={icon} />
      </button>
    </div>
  );
}

export default function Checkout() {
  const { etapa = 'identificacao' } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data: cfg, error: cfgError } = useStoreConfig();
  const { items, prefs, setPrefs, clear } = useCart();
  const { customer, logout } = useCustomer();
  const [f, setF] = useState<CheckoutForm>(loadForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [cep, setCep] = useState(maskCep(prefs.cep ?? ''));
  const [cepBusy, setCepBusy] = useState(false);
  const lastCep = useRef('');
  const [placing, setPlacing] = useState(false);
  const [placeErr, setPlaceErr] = useState('');
  const step = Math.max(0, STEPS.findIndex((s) => s.slug === etapa));
  const { data: q, refetch } = useCartQuote({ payment_method: step >= 3 ? prefs.payment_method : null });
  useSeo(cfg ? `Finalizar compra | ${cfg.store_name}` : undefined);
  useEffect(() => {
    if (items.length) trackBeginCheckout(items.map((i) => ({ item_id: i.sku, item_name: i.name, price: Number(i.price), quantity: i.qty })));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    try {
      sessionStorage.setItem(FORM_KEY, JSON.stringify(f));
    } catch {
      /* ignora */
    }
  }, [f]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [step]);
  // Cliente logada: completa o que estiver vazio com os dados e o endereço principal da conta.
  useEffect(() => {
    if (!customer) return;
    const a = customer.addresses.find((x) => x.is_default) ?? customer.addresses[0];
    setF((s) => {
      const n = { ...s };
      if (!n.name) n.name = customer.name;
      if (!n.email) n.email = customer.email;
      if (!n.cpf && customer.cpf) n.cpf = maskCpf(customer.cpf);
      if (!n.phone && customer.phone) n.phone = maskPhone(customer.phone);
      if (a && !n.street && !n.number) Object.assign(n, { street: a.street, number: a.number, complement: a.complement ?? '', district: a.district, city: a.city, state: a.state });
      return n;
    });
    if (a && !onlyDigits(prefs.cep ?? '')) {
      setCep(maskCep(a.cep));
      setPrefs({ cep: onlyDigits(a.cep) });
    }
    // só quando a conta carrega
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer?.email]);
  const pickAddress = (a: CustomerAddress) => {
    setF((s) => ({ ...s, street: a.street, number: a.number, complement: a.complement ?? '', district: a.district, city: a.city, state: a.state }));
    setCep(maskCep(a.cep));
    setPrefs({ cep: onlyDigits(a.cep), shipping_id: null });
    setErrors({});
  };
  useEffect(() => {
    if (q && !q.shipping.selected && q.shipping.options.length && prefs.cep) setPrefs({ shipping_id: q.shipping.options[0].id });
  }, [q, prefs.cep, setPrefs]);
  useEffect(() => {
    if (cfg && !prefs.payment_method) setPrefs({ payment_method: cfg.payment_methods[0] ?? 'pix' });
  }, [cfg, prefs.payment_method, setPrefs]);

  // CEP já informado no carrinho/produto e endereço ainda vazio: puxa o endereço sozinho.
  useEffect(() => {
    const d = onlyDigits(cep);
    if (step !== 1 || d.length !== 8 || f.street.trim() || f.city.trim()) return;
    let off = false;
    void findCep(d).then((r) => {
      if (off || !r || r === 'nao-encontrado') return;
      setF((s) => (s.street.trim() || s.city.trim() ? s : { ...s, street: r.street, district: r.district, city: r.city, state: r.state }));
    });
    return () => { off = true; };
    // só ao entrar na etapa de endereço
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // Quem chega direto numa etapa adiante volta para a primeira etapa incompleta.
  useEffect(() => {
    for (let s = 0; s < Math.min(step, 2); s++) {
      const e: Record<string, string> = {};
      if (s === 0 && (!/\S+\s+\S+/.test(f.name.trim()) || !cpfValid(f.cpf) || !f.email.includes('@') || onlyDigits(f.phone).length < 10)) e.x = '1';
      if (s === 1 && (onlyDigits(prefs.cep ?? '').length !== 8 || !f.street.trim() || !f.number.trim() || !f.city.trim() || !f.state)) e.x = '1';
      if (e.x) {
        nav(`/checkout/${STEPS[s].slug}`, { replace: true });
        return;
      }
    }
    // só ao trocar de etapa
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const set = <K extends keyof CheckoutForm>(k: K, v: CheckoutForm[K]) => {
    setF((s) => ({ ...s, [k]: v }));
    setErrors((e) => ({ ...e, [k]: '' }));
  };
  const go = (i: number) => nav(`/checkout/${STEPS[i].slug}`);

  const methods = useMemo(() => q?.payment.methods ?? cfg?.payment_methods ?? ['pix'], [q, cfg]);

  if (cfgError) return <Navigate to="/" replace />;
  if (!items.length && !placing) return <Navigate to="/carrinho" replace />;

  const lookupCep = async (raw: string) => {
    const d = onlyDigits(raw);
    if (d.length !== 8) return;
    setPrefs({ cep: d });
    lastCep.current = d;
    setCepBusy(true);
    const r = await findCep(d);
    if (lastCep.current !== d) return; // a cliente já digitou outro CEP
    setCepBusy(false);
    if (r === 'nao-encontrado') {
      setErrors((e) => ({ ...e, cep: CEP_NOT_FOUND }));
    } else if (r) {
      setF((s) => ({ ...s, street: r.street, district: r.district, city: r.city, state: r.state }));
      setErrors((e) => ({ ...e, cep: '', street: '', district: '', city: '', state: '' }));
      // Endereço achado: o próximo passo é o número.
      setTimeout(() => document.getElementById(r.street ? 'ck-numero' : 'ck-rua')?.focus(), 0);
    }
  };

  const check = (s: number) => {
    const e: Record<string, string> = {};
    if (s === 0) {
      if (!/\S+\s+\S+/.test(f.name.trim())) e.name = 'Informe nome e sobrenome.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) e.email = 'E-mail inválido.';
      if (!cpfValid(f.cpf)) e.cpf = 'CPF inválido.';
      if (![10, 11].includes(onlyDigits(f.phone).length)) e.phone = 'Telefone com DDD.';
    }
    if (s === 1) {
      if (onlyDigits(cep).length !== 8) e.cep = 'CEP com 8 números.';
      if (!f.street.trim()) e.street = 'Informe o endereço.';
      if (!f.number.trim()) e.number = 'Informe o número.';
      if (!f.district.trim()) e.district = 'Informe o bairro.';
      if (!f.city.trim()) e.city = 'Informe a cidade.';
      if (!UFS.includes(f.state)) e.state = 'UF';
    }
    if (s === 2 && !q?.shipping.selected) e.shipping = 'Escolha uma opção de entrega.';
    if (s === 3 && !prefs.payment_method) e.payment = 'Escolha a forma de pagamento.';
    return e;
  };
  const validate = (s: number) => {
    const e = check(s);
    setErrors(e);
    return Object.keys(e).length === 0;
  };
  const next = (s: number) => {
    if (!validate(s)) return;
    if (s === 1) setPrefs({ cep: onlyDigits(cep) });
    go(s + 1);
  };

  const confirm = async () => {
    if (!q) return;
    for (let s = 0; s < 4; s++) {
      if (!validate(s)) return go(s);
    }
    setPlacing(true);
    setPlaceErr('');
    try {
      const r = await placeOrder({
        ...f, cpf: onlyDigits(f.cpf), phone: onlyDigits(f.phone), state: f.state,
        items: items.map((i) => ({ id: i.id, quantity: i.qty })), coupon: prefs.coupon, cep: prefs.cep, shipping_id: prefs.shipping_id,
        gift_wrap: prefs.gift_wrap, payment_method: prefs.payment_method, installments: prefs.installments, expected_total: q.total,
      });
      try {
        sessionStorage.setItem(`lj_pedido_${r.number}`, r.token);
      } catch {
        /* ignora */
      }
      qc.setQueryData(['store', 'order', r.number, r.token], r.order);
      qc.invalidateQueries({ queryKey: ['store', 'account-orders'] });
      qc.invalidateQueries({ queryKey: ['store', 'account'] });
      clear();
      // Cartão: segue para o ambiente seguro do Mercado Pago; a volta cai na página do pedido.
      if (r.order.payment?.checkout_url) {
        window.history.replaceState(null, '', storeHref(`/pedido/${r.number}?token=${r.token}`));
        window.location.assign(r.order.payment.checkout_url);
        return;
      }
      nav(`/pedido/${r.number}?token=${r.token}`, { replace: true });
    } catch (ex) {
      setPlacing(false);
      if (ex instanceof ApiError) {
        if (ex.status === 422) {
          const fe: Record<string, string> = {};
          Object.keys(ex.errors).forEach((k) => (fe[k] = ex.errors[k][0]));
          setErrors(fe);
          const target = ['name', 'email', 'cpf', 'phone'].some((k) => fe[k]) ? 0 : ['cep', 'street', 'number', 'district', 'city', 'state'].some((k) => fe[k]) ? 1 : 4;
          setPlaceErr(ex.message);
          if (target !== 4) go(target);
        } else {
          setPlaceErr(ex.message);
          refetch();
          qc.invalidateQueries({ queryKey: ['store', 'products'] });
        }
      } else setPlaceErr('Não foi possível concluir agora. Tente de novo em instantes.');
    }
  };

  const freeMin = q?.shipping.free_shipping_min;

  return (
    <div className="lj lj-ck">
      <CheckoutHeader cfg={cfg} />
      <main className="lj-ck-corpo" id="conteudo">
        <Stepper current={step} />
        <Issues q={q} />
        <div className={`lj-ck-grade ${step === 4 ? 'lj-ck-grade--revisao' : ''}`}>
          {step === 0 && (
            <StepCard icon="user" title="Identificação">
              {customer ? (
                <p className="lj-ck-conta">Comprando como <strong>{customer.name}</strong>. O pedido fica salvo em Minha Conta. <button type="button" onClick={() => { void logout(); setF(EMPTY); }}>Não é você? Sair</button></p>
              ) : (
                <p className="lj-ck-conta">Já tem conta? <Link to="/conta?voltar=/checkout">Entre</Link> para usar seus dados e endereços salvos, ou continue sem cadastro.</p>
              )}
              <p className="lj-ck-dica">Seus dados são usados só para emitir o pedido e falar com você sobre a entrega.</p>
              <div className="lj-ck-campos">
                <Field label="Nome completo" required error={errors.name}><input value={f.name} onChange={(e) => set('name', e.target.value)} autoComplete="name" maxLength={120} /></Field>
                <Field label="E-mail" required error={errors.email}><input type="email" value={f.email} onChange={(e) => set('email', e.target.value.trim())} autoComplete="email" maxLength={160} /></Field>
                <Field label="CPF" required error={errors.cpf}><input value={f.cpf} onChange={(e) => set('cpf', maskCpf(e.target.value))} inputMode="numeric" placeholder="000.000.000-00" /></Field>
                <Field label="Telefone / WhatsApp" required error={errors.phone}>
                  <span className="lj-campo__ico"><Icon name="whatsapp" /><input value={f.phone} onChange={(e) => set('phone', maskPhone(e.target.value))} inputMode="tel" autoComplete="tel-national" placeholder="(31) 9 9999-9999" /></span>
                </Field>
                <label className="lj-check">
                  <input type="checkbox" checked={f.marketing_opt_in} onChange={(e) => set('marketing_opt_in', e.target.checked)} />
                  <span>Quero receber novidades, promoções e lançamentos da {cfg?.store_name ?? 'loja'}.</span>
                </label>
              </div>
              <Nav next={() => next(0)} label="Continuar para o Endereço" />
            </StepCard>
          )}

          {step === 1 && (
            <StepCard icon="pin" title="Endereço de Entrega">
              {!!customer?.addresses.length && (
                <div className="lj-ck-salvos" role="group" aria-label="Endereços salvos">
                  {customer.addresses.map((a) => {
                    const on = onlyDigits(cep) === onlyDigits(a.cep) && f.street === a.street && f.number === a.number;
                    return (
                      <button type="button" key={a.id} className={on ? 'is-on' : ''} onClick={() => pickAddress(a)} aria-pressed={on}>
                        <Icon name="pin" />
                        <span><strong>{a.label || (a.is_default ? 'Principal' : 'Endereço salvo')}</strong><small>{a.street}, {a.number} · {a.city}/{a.state}</small></span>
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="lj-ck-campos lj-ck-campos--2">
                <Field label="CEP" required error={errors.cep} className="lj-col-2">
                  <span className="lj-campo__ico lj-campo__ico--fim">
                    <input value={cep} inputMode="numeric" autoComplete="postal-code" placeholder="00000-000"
                      onChange={(e) => { const v = maskCep(e.target.value); setCep(v); setErrors((x) => ({ ...x, cep: '' })); if (onlyDigits(v).length === 8) void lookupCep(v); else { lastCep.current = ''; setCepBusy(false); } }} />
                    <Icon name={cepBusy ? 'sparkle' : 'search'} />
                  </span>
                </Field>
                <Field label="Endereço" required error={errors.street} className="lj-col-2"><input id="ck-rua" value={f.street} onChange={(e) => set('street', e.target.value)} autoComplete="address-line1" maxLength={160} /></Field>
                <Field label="Número" required error={errors.number}><input id="ck-numero" value={f.number} onChange={(e) => set('number', e.target.value)} maxLength={20} /></Field>
                <Field label="Complemento"><input value={f.complement} onChange={(e) => set('complement', e.target.value)} autoComplete="address-line2" maxLength={80} /></Field>
                <Field label="Bairro" required error={errors.district} className="lj-col-2"><input value={f.district} onChange={(e) => set('district', e.target.value)} maxLength={80} /></Field>
                <Field label="Cidade" required error={errors.city}><input value={f.city} onChange={(e) => set('city', e.target.value)} autoComplete="address-level2" maxLength={80} /></Field>
                <Field label="UF" required error={errors.state}>
                  <select value={f.state} onChange={(e) => set('state', e.target.value)} autoComplete="address-level1">
                    <option value="">—</option>
                    {UFS.map((u) => <option key={u}>{u}</option>)}
                  </select>
                </Field>
              </div>
              <Nav back={() => go(0)} next={() => next(1)} label="Continuar para a Entrega" />
            </StepCard>
          )}

          {step === 2 && (
            <StepCard icon="box" title="Opções de Entrega">
              <div className="lj-opcoes" role="radiogroup" aria-label="Opções de entrega">
                {(q?.shipping.options ?? []).map((o) => (
                  <label key={o.id} className={`lj-opcao ${prefs.shipping_id === o.id ? 'is-on' : ''}`}>
                    <input type="radio" name="entrega" checked={prefs.shipping_id === o.id} onChange={() => setPrefs({ shipping_id: o.id })} />
                    <Icon name="truck" className="lj-opcao__ico" />
                    <span className="lj-opcao__txt"><strong>{o.name}</strong>{o.days && <small>Prazo: {o.days}</small>}</span>
                    <b className={o.free ? 'lj-verde' : ''}>{o.free ? 'Grátis' : brl(o.price)}</b>
                  </label>
                ))}
              </div>
              {errors.shipping && <p className="lj-erro">{errors.shipping}</p>}
              {freeMin && (
                <div className="lj-ck-faixa lj-ck-faixa--verde">
                  <Icon name="truck-big" />
                  <span><strong>Frete Grátis</strong>A partir de {brl(freeMin)} em compras{q?.shipping.remaining_for_free ? `. Faltam ${brl(q.shipping.remaining_for_free)}.` : '. Você ganhou!'}</span>
                </div>
              )}
              {cfg && (
                <div className="lj-ck-faixa">
                  <Icon name="box" />
                  <span><strong>Previsão de entrega</strong>{cfg.dispatch_time}. {cfg.delivery_estimate}.</span>
                </div>
              )}
              <Nav back={() => go(1)} next={() => next(2)} label="Continuar para o Pagamento" />
            </StepCard>
          )}

          {step === 3 && (
            <StepCard icon="card" title="Forma de Pagamento">
              <div className="lj-opcoes" role="radiogroup" aria-label="Formas de pagamento">
                {methods.includes('pix') && (
                  <PayOption m="pix" icon="pix" title="Pix" sub={Number(q?.payment.pix_discount_pct ?? cfg?.pix_discount_pct ?? 0) > 0 ? `${q?.payment.pix_discount_pct ?? cfg?.pix_discount_pct}% de desconto no Pix` : 'Pagamento instantâneo'} badge="Aprovação imediata" />
                )}
                {methods.includes('cartao') && (
                  <PayOption m="cartao" icon="card" title="Cartão de Crédito" sub={`Em até ${q?.payment.max_installments ?? cfg?.max_installments ?? 1}x sem juros`}>
                    {prefs.payment_method === 'cartao' && q && q.payment.max_installments > 1 && (
                      <select className="lj-opcao__parcelas" aria-label="Parcelas" value={Math.min(prefs.installments, q.payment.max_installments)}
                        onChange={(e) => setPrefs({ installments: Number(e.target.value) })}>
                        {Array.from({ length: q.payment.max_installments }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>{n}x de {brl(Number(q.total) / n)} sem juros</option>
                        ))}
                      </select>
                    )}
                  </PayOption>
                )}
                {methods.includes('boleto') && <PayOption m="boleto" icon="barcode" title="Boleto Bancário" sub="Vencimento em até 3 dias úteis" />}
              </div>
              {errors.payment && <p className="lj-erro">{errors.payment}</p>}
              <p className="lj-ck-dica"><Icon name="lock" /> {cfg?.online_payment
                ? prefs.payment_method === 'cartao' ? 'Ao confirmar, você vai para o ambiente seguro do Mercado Pago para digitar os dados do cartão.' : prefs.payment_method === 'pix' ? 'Ao confirmar, mostramos o QR Code do Pix. A aprovação é imediata.' : 'Ao confirmar, geramos o boleto. A compensação leva até 3 dias úteis.'
                : 'O pagamento é feito em ambiente seguro. A loja nunca guarda os dados do seu cartão.'}</p>
              <Nav back={() => go(2)} next={() => next(3)} label="Continuar para a Revisão" />
            </StepCard>
          )}

          {step === 4 && q && (
            <StepCard icon="user" title="Revisão do Pedido">
              <ul className="lj-ck-resumo__itens lj-ck-resumo__itens--revisao">
                {q.items.map((i) => (
                  <li key={i.id}>
                    {i.image ? <img src={i.image} alt="" /> : <span className="lj-ck-resumo__sem" />}
                    <span><strong>{i.name}</strong><small>Qtd: {i.quantity}{i.preorder ? ' · sob encomenda' : ''}</small></span>
                    <b>{brl(i.total)}</b>
                  </li>
                ))}
              </ul>
              <Totals q={q} label="Total a Pagar" />
              <div className="lj-ck-info">
                <Icon name="pin" />
                <div>
                  <strong>Entregar em <button type="button" className="lj-link" onClick={() => go(1)}>alterar</button></strong>
                  <p>{f.street}, {f.number}{f.complement ? ` – ${f.complement}` : ''}<br />{f.district} – {f.city}/{f.state} – CEP {maskCep(prefs.cep ?? '')}</p>
                </div>
              </div>
              <div className="lj-ck-info">
                <Icon name="card" />
                <div>
                  <strong>Pagamento <button type="button" className="lj-link" onClick={() => go(3)}>alterar</button></strong>
                  <p>
                    {prefs.payment_method === 'pix' && `Pix${Number(q.payment.discount) > 0 ? ` (${q.payment.pix_discount_pct}% de desconto)` : ''}`}
                    {prefs.payment_method === 'cartao' && `Cartão de crédito em ${Math.min(prefs.installments, q.payment.max_installments)}x sem juros`}
                    {prefs.payment_method === 'boleto' && 'Boleto bancário'}
                  </p>
                </div>
              </div>
              {placeErr && <p className="lj-erro lj-ck-erro" role="alert">{placeErr}</p>}
              <Nav back={() => go(3)} next={confirm} label="Confirmar Compra" icon="check" busy={placing} />
              <p className="lj-ck-dica lj-ck-dica--centro">Ao confirmar, você concorda com os <Link to="/termos">Termos de uso</Link> e a <Link to="/privacidade">Política de privacidade</Link>.</p>
            </StepCard>
          )}

          {step < 4 && <Summary q={q} />}
        </div>
      </main>
    </div>
  );

  function PayOption({ m, icon, title, sub, badge, children }: { m: PaymentMethod; icon: IconName; title: string; sub: string; badge?: string; children?: ReactNode }) {
    const on = prefs.payment_method === m;
    return (
      <label className={`lj-opcao ${on ? 'is-on' : ''}`}>
        <input type="radio" name="pagamento" checked={on} onChange={() => { setPrefs({ payment_method: m }); setErrors((e) => ({ ...e, payment: '' })); }} />
        <Icon name={icon} className={`lj-opcao__ico ${m === 'pix' ? 'lj-opcao__ico--pix' : ''}`} />
        <span className="lj-opcao__txt"><strong>{title}</strong><small className={m === 'pix' ? 'lj-verde' : ''}>{sub}</small>{children}</span>
        {badge && <em className="lj-selo-mini">{badge}</em>}
      </label>
    );
  }
}
