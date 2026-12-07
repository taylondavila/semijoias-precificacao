import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { Spinner } from './components/ui';
import { useAuth } from './lib/auth';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Materials from './pages/Materials';
import MaterialEditor from './pages/MaterialEditor';
import Products from './pages/Products';
import ProductEditor from './pages/ProductEditor';
import CalculatorPage from './pages/Calculator';
import Stock from './pages/Stock';
import PriceTable from './pages/PriceTable';
import Reports from './pages/Reports';
import SettingsPage from './pages/Settings';
import Orders from './pages/Orders';
import Customers from './pages/Customers';
import Finance from './pages/Finance';
import Sales from './pages/Sales';

export default function App() {
  return <Admin />;
}

function Admin() {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Login />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="materiais" element={<Materials />} />
        <Route path="materiais/novo" element={<MaterialEditor />} />
        <Route path="materiais/:id" element={<MaterialEditor />} />
        <Route path="produtos" element={<Products />} />
        <Route path="produtos/novo" element={<ProductEditor />} />
        <Route path="produtos/:id" element={<ProductEditor />} />
        <Route path="calculadora" element={<CalculatorPage />} />
        <Route path="estoque" element={<Stock />} />
        <Route path="precos" element={<PriceTable />} />
        <Route path="pedidos" element={<Orders />} />
        <Route path="clientes" element={<Customers />} />
        <Route path="vendas" element={<Sales />} />
        <Route path="financeiro" element={<Finance />} />
        <Route path="relatorios" element={<Reports />} />
        <Route path="configuracoes" element={<SettingsPage />} />
        <Route path="*" element={<Dashboard />} />
      </Route>
    </Routes>
  );
}
