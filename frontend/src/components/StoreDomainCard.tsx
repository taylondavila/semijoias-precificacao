import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, ExternalLink, Globe } from 'lucide-react';
import { api } from '../lib/api';
import type { StoreSettingsAdmin } from '../lib/types';
import { Badge, Card, Field, Input, fieldError } from './ui';

/**
 * Domínio próprio da loja (ex.: www.lojadela.com.br). Três passos: cadastrar o domínio,
 * apontar o DNS para o servidor e verificar. Só depois de verificado ele vira o endereço oficial.
 */
export function StoreDomainCard({ data, className = '' }: { data: StoreSettingsAdmin; className?: string }) {
  const qc = useQueryClient();
  const d = data.domain;
  const [value, setValue] = useState(d?.host ?? '');
  useEffect(() => setValue(d?.host ?? ''), [d?.host]);
  const done = (s: StoreSettingsAdmin) => qc.setQueryData(['store-settings'], (old: StoreSettingsAdmin | undefined) => ({ ...old, ...s, config: old?.config ?? s.config }));
  const save = useMutation({ mutationFn: (domain: string | null) => api.put<StoreSettingsAdmin>('/settings/store/domain', { domain }), onSuccess: done });
  const verify = useMutation({ mutationFn: () => api.post<StoreSettingsAdmin>('/settings/store/domain/verify'), onSuccess: done });
  const host = d?.host;
  const isWww = !!host?.startsWith('www.');
  const changed = value.trim().toLowerCase() !== (host ?? '');
  // Com a Cloudflare, o HTTPS sai sozinho e ninguém precisa mexer no Easypanel.
  const cf = d?.mode === 'cloudflare';
  const sub = host && host.split('.').length > 2 ? host.split('.')[0] : 'www';

  return (
    <Card title="Domínio próprio" className={className}
      description="Use um endereço seu, como www.sualoja.com.br, no lugar do endereço do sistema. Você precisa ter o domínio registrado (ex.: no Registro.br)."
      actions={host && <span className="shrink-0 whitespace-nowrap">{d?.verified ? <Badge tone="good"><CheckCircle2 size={13} /> Ativo</Badge> : <Badge tone="warn"><Clock size={13} /> Aguardando verificação</Badge>}</span>}>
      <Field label="Domínio" hint="Recomendado: com www (ex.: www.sualoja.com.br)." error={fieldError(save.error, 'domain')}>
        <div className="flex flex-wrap gap-2">
          <Input className="min-w-0 flex-1" value={value} placeholder="www.sualoja.com.br" maxLength={190} autoCapitalize="none" spellCheck={false}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (changed && value.trim()) save.mutate(value.trim()); } }} />
          <button type="button" className="btn-primary shrink-0" disabled={!changed || !value.trim() || save.isPending} onClick={() => save.mutate(value.trim())}>
            {save.isPending ? 'Salvando…' : 'Salvar domínio'}
          </button>
          {host && (
            <button type="button" className="btn-ghost shrink-0" disabled={save.isPending}
              onClick={() => { if (window.confirm('Remover o domínio próprio? A loja volta a funcionar só no endereço do sistema.')) save.mutate(null); }}>
              Remover
            </button>
          )}
        </div>
      </Field>
      {save.error && !fieldError(save.error, 'domain') && <p className="mt-1 text-xs text-red-700">{save.error.message}</p>}
      {!d?.verified && data.warning && <p className="mt-1 text-xs text-amber-800">{data.warning}</p>}

      {host && d?.verified && (
        <div className="mt-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm">
          <div className="font-medium">Sua loja está no ar em <a className="underline" href={`https://${host}`} target="_blank" rel="noreferrer">{host} <ExternalLink size={12} className="inline" /></a></div>
          <p className="mt-1 text-xs text-muted">Os links antigos (/loja/{data.store_slug}) levam para o domínio novo. E-mails, Google e Mercado Pago já usam o domínio novo.</p>
          {data.warning && <p className="mt-1 text-xs text-amber-800">Última verificação: {data.warning}</p>}
        </div>
      )}

      {host && !d?.verified && cf && (
        <div className="mt-4 space-y-3 text-sm">
          <div>
            <div className="font-medium">1. Aponte o domínio para a loja</div>
            <p className="text-xs text-muted">No site onde você registrou o domínio (Registro.br, GoDaddy, Hostinger…), na parte de DNS, crie este registro:</p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-xs">
                <thead className="text-muted"><tr><th className="py-1 pr-3 font-medium">Tipo</th><th className="py-1 pr-3 font-medium">Nome</th><th className="py-1 font-medium">Valor (aponta para)</th></tr></thead>
                <tbody className="font-mono">
                  <tr className="border-t"><td className="py-1.5 pr-3">CNAME</td><td className="py-1.5 pr-3">{sub}</td><td className="py-1.5 break-all">{d?.cname_target}</td></tr>
                </tbody>
              </table>
            </div>
            {!isWww && host.split('.').length <= 3 && (
              <p className="mt-1 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
                Domínios sem “www” (como {host}) normalmente não aceitam CNAME. Prefira cadastrar <strong>www.{host}</strong>.
              </p>
            )}
            <p className="mt-1 text-xs text-muted">O certificado de segurança (HTTPS) é criado sozinho. A mudança pode levar de alguns minutos a algumas horas para valer.</p>
          </div>
          <div>
            <div className="font-medium">2. Verifique</div>
            <p className="text-xs text-muted">Depois de criar o registro, clique em verificar. Enquanto não for verificado, a loja continua no endereço atual.</p>
            <button type="button" className="btn-primary mt-2" disabled={verify.isPending} onClick={() => verify.mutate()}>
              <Globe size={15} /> {verify.isPending ? 'Verificando…' : 'Verificar domínio'}
            </button>
            {verify.error && <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">{verify.error.message}</p>}
          </div>
        </div>
      )}

      {host && !d?.verified && !cf && (
        <div className="mt-4 space-y-3 text-sm">
          <div>
            <div className="font-medium">1. Aponte o domínio para o servidor</div>
            <p className="text-xs text-muted">No site onde você registrou o domínio (Registro.br, GoDaddy, Hostinger, Cloudflare…), na parte de DNS, crie {isWww ? 'este registro' : 'estes registros'}:</p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-xs">
                <thead className="text-muted"><tr><th className="py-1 pr-3 font-medium">Tipo</th><th className="py-1 pr-3 font-medium">Nome</th><th className="py-1 font-medium">Valor (aponta para)</th></tr></thead>
                <tbody className="font-mono">
                  {isWww ? (
                    <tr className="border-t"><td className="py-1.5 pr-3">CNAME</td><td className="py-1.5 pr-3">www</td><td className="py-1.5 break-all">{d?.cname_target ?? '—'}</td></tr>
                  ) : (
                    <tr className="border-t"><td className="py-1.5 pr-3">A</td><td className="py-1.5 pr-3">@ (deixe em branco)</td><td className="py-1.5">{d?.ip ?? 'IP do servidor (veja no Easypanel)'}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            {isWww && <p className="mt-1 text-xs text-muted">Quer que <strong>{host.slice(4)}</strong> (sem www) também funcione? Crie também um registro <span className="font-mono">A</span> com nome <span className="font-mono">@</span> apontando para <span className="font-mono">{d?.ip ?? 'o IP do servidor'}</span>.</p>}
            <p className="mt-1 text-xs text-muted">Se usa Cloudflare, deixe a nuvem cinza (“Somente DNS”). A mudança pode levar de alguns minutos a algumas horas para valer.</p>
          </div>
          <div>
            <div className="font-medium">2. Adicione o domínio no servidor</div>
            <p className="text-xs text-muted">
              O responsável pelo sistema adiciona <span className="font-mono">{host}</span>{isWww ? <> (e <span className="font-mono">{host.slice(4)}</span>, se for usar)</> : null} no Easypanel,
              em Serviço <strong>app</strong> › Domains › Add Domain, com HTTPS ligado e porta 80. O certificado é criado sozinho.
            </p>
          </div>
          <div>
            <div className="font-medium">3. Verifique</div>
            <p className="text-xs text-muted">Quando os passos acima estiverem prontos, clique em verificar. Enquanto não for verificado, a loja continua no endereço atual.</p>
            <button type="button" className="btn-primary mt-2" disabled={verify.isPending} onClick={() => verify.mutate()}>
              <Globe size={15} /> {verify.isPending ? 'Verificando…' : 'Verificar domínio'}
            </button>
            {verify.error && <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">{verify.error.message}</p>}
          </div>
        </div>
      )}
      {host && d?.verified && (
        <button type="button" className="btn-ghost mt-3 text-xs" disabled={verify.isPending} onClick={() => verify.mutate()}>
          {verify.isPending ? 'Verificando…' : 'Verificar de novo'}
        </button>
      )}
      {d?.verified && verify.error && <p className="mt-1 text-xs text-red-700">{verify.error.message}</p>}
    </Card>
  );
}
