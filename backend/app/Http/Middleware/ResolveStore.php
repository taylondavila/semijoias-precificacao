<?php

namespace App\Http\Middleware;

use App\Services\StoreContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Escolhe a loja da requisição pelo cabeçalho X-Loja (ou ?loja=), depois pelo domínio próprio. Sem nada, usa a loja padrão. */
class ResolveStore
{
    public function __construct(private StoreContext $store) {}

    public function handle(Request $request, Closure $next): Response
    {
        $slug = $request->header('X-Loja') ?: $request->query('loja');
        if (is_string($slug) && $slug !== '') {
            abort_unless(preg_match('/^[a-z0-9-]{1,60}$/i', $slug), 404, 'Loja não encontrada.');
            $this->store->useSlug($slug);
            abort_unless($this->store->settings(), 404, 'Loja não encontrada.');
        } elseif ($own = StoreContext::forHost($request->getHost())) {
            // Loja aberta pelo domínio próprio (www.lojadela.com.br)
            $this->store->use($own);
        } else {
            $this->store->useSlug(null);
        }

        return $next($request);
    }
}
