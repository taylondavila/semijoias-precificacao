import { useEffect } from 'react';
import { Route, Routes } from 'react-router-dom';
import { CartProvider } from './cart';
import Shell from './Shell';
import Home from './pages/Home';
import Catalog from './pages/Catalog';
import ProductPage from './pages/ProductPage';
import Cart from './pages/Cart';
import Favorites from './pages/Favorites';
import { Contact, NotFound, Privacy, Returns, Terms } from './pages/Info';
import Account, { ResetPassword } from './pages/Account';
import { CustomerProvider } from './account';
import { StoreAnalytics } from './analytics';
import Checkout from './pages/Checkout';
import { OrderSuccess, Tracking } from './pages/Order';
import './store.css';
import './checkout.css';
import './account.css';

const FONTS = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,600;0,700;1,600;1,700&family=Nunito+Sans:opsz,wght@6..12,400..900&display=swap';

/** Loja virtual pública (/loja). Carregada sob demanda, separada do painel. */
export default function StoreApp() {
  useEffect(() => {
    if (!document.querySelector(`link[href="${FONTS}"]`)) {
      const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: FONTS });
      document.head.appendChild(l);
    }
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#3e0a19');
  }, []);
  return (
    <CustomerProvider>
    <CartProvider>
      <Routes>
        <Route path="/loja/checkout/:etapa?" element={<Checkout />} />
        <Route path="/loja/pedido/:numero" element={<OrderSuccess />} />
        <Route path="/loja" element={<Shell />}>
          <Route index element={<Home />} />
          <Route path="produtos" element={<Catalog />} />
          <Route path="categoria/:slug" element={<Catalog />} />
          <Route path="produto/:slug" element={<ProductPage />} />
          <Route path="carrinho" element={<Cart />} />
          <Route path="favoritos" element={<Favorites />} />
          <Route path="conta" element={<Account />} />
          <Route path="conta/redefinir" element={<ResetPassword />} />
          <Route path="conta/pedidos/:numero" element={<Account />} />
          <Route path="conta/:aba" element={<Account />} />
          <Route path="rastreio" element={<Tracking />} />
          <Route path="contato" element={<Contact />} />
          <Route path="trocas-e-devolucoes" element={<Returns />} />
          <Route path="privacidade" element={<Privacy />} />
          <Route path="termos" element={<Terms />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
      <StoreAnalytics />
    </CartProvider>
    </CustomerProvider>
  );
}
