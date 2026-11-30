import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import App from './App';
import { AuthProvider } from './lib/auth';
import { setStoreSlug, slugFromPath } from './store/base';
import { StoreRedirect } from './store/StoreRedirect';

const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } } });

const StoreApp = lazy(() => import('./store/StoreApp'));

// A loja de cada conta vive em /loja/{slug}; o roteador da loja usa esse endereço como base.
const path = window.location.pathname;
const isStore = path === '/loja' || path.startsWith('/loja/');
const slug = isStore ? slugFromPath(path) : null;
if (slug) setStoreSlug(slug);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      {isStore ? (
        slug ? (
          <BrowserRouter basename={`/loja/${slug}`}>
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
