import { useEffect, useState } from 'react';
import { api } from '../lib/api';

/** /loja sem o nome da loja (ou link antigo): descobre a loja padrão e vai para /loja/{slug}/... */
export function StoreRedirect() {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    api.get<{ slug: string }>('/store/config')
      .then((c) => {
        const rest = window.location.pathname.replace(/^\/loja/, '');
        window.location.replace(`/loja/${c.slug}${rest}${window.location.search}${window.location.hash}`);
      })
      .catch(() => setFailed(true));
  }, []);
  if (!failed) return null;
  return (
    <div style={{ fontFamily: 'system-ui, sans-serif', padding: '64px 16px', textAlign: 'center', color: '#3e0a19' }}>
      <h1 style={{ fontSize: 24, marginBottom: 8 }}>Loja não encontrada</h1>
      <p>Confira o endereço da loja.</p>
    </div>
  );
}
