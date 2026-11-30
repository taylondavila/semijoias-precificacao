import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import App from './App';
import { AuthProvider } from './lib/auth';
import { setStoreSlug, slugFromPath, storeFromPage } from './store/base';
import { StoreRedirect } from './store/StoreRedirect';

const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } } });

const StoreApp = lazy(() => import('./store/StoreApp'));

// A loja de cada conta vive em /loja/{slug} ou na raiz do domínio próprio; o roteador da loja usa esse endereço como base.
const path = window.location.pathname;
const fromPage = storeFromPage();
const onOwnDomain = fromPage?.base === '';
const isStore = onOwnDomain || path === '/loja' || path.startsWith('/loja/');
const slug = onOwnDomain ? fromPage!.slug : isStore ? slugFromPath(path) : null;
const basename = onOwnDomain ? '/' : `/loja/${slug}`;
if (slug) setStoreSlug(slug, onOwnDomain ? '' : basename);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      {isStore ? (
        slug ? (
          <BrowserRouter basename={basename}>
            <Suspense fallback={null}>
              <StoreApp />
            </Suspense>
          </BrowserRouter>
        ) : (
          <StoreRedirect />
        )
      ) : (
        <BrowserRouter>
          <AuthProvider>
            <App />
          </AuthProvider>
        </BrowserRouter>
      )}
    </QueryClientProvider>
  </StrictMode>,
);
