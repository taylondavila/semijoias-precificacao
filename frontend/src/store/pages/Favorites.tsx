import { Link, useOutletContext } from 'react-router-dom';
import { Icon } from '../Icon';
import { useCatalog, type StoreConfig } from '../api';
import { useCart } from '../cart';
import { CardSkeleton, ProductCard } from '../ProductCard';
import { useSeo } from '../seo';

export default function Favorites() {
  const cfg = useOutletContext<StoreConfig | undefined>();
  const { favorites } = useCart();
  useSeo(cfg ? `Favoritos | ${cfg.store_name}` : undefined);
  const ids = favorites.slice(0, 100).join(',');
  const { data, isLoading } = useCatalog({ ids: ids || '0' });

  return (
    <div className="lj-pagina">
      <h1 className="lj-pagina__titulo"><Icon name="heart" /> Meus Favoritos</h1>
      {!favorites.length ? (
        <div className="lj-vazio">
          <p>Toque no coração das peças que você ama para guardá-las aqui.</p>
          <Link to="/loja/produtos" className="lj-btn-vinho">Ver produtos</Link>
        </div>
      ) : (
        <div className="lj-grade lj-grade--catalogo">
          {isLoading ? Array.from({ length: Math.min(6, favorites.length) }, (_, i) => <CardSkeleton key={i} />) : data?.data.map((p) => <ProductCard key={p.id} p={p} />)}
        </div>
      )}
    </div>
  );
}
