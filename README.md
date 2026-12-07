# Sistema de Precificação de Semi Joias

Controle de custos, montagem de peças, precificação (markup ou margem), estoque, vendas presenciais, financeiro e relatórios para lojas de semi joias.

- **backend/**: API em Laravel 13 + PostgreSQL, login por token (Sanctum). A mesma API serve o site e um futuro app de celular.
- **frontend/**: app React + TypeScript + Tailwind, responsivo (menu lateral no computador, barra inferior no celular).
- **Dockerfile**: empacota tudo em um único container para publicar no Easypanel (ou qualquer servidor com Docker).

## Regras de cálculo

Toda conta de dinheiro usa precisão decimal (BigDecimal no PHP, decimal.js no React). O preço final é arredondado para 2 casas.

| Tipo de material | Custo por unidade de consumo |
|---|---|
| Por metro | custo por metro ÷ 100 (por cm). Ex.: R$ 18,00/m × 45 cm = **R$ 8,10** |
| Por pacote | custo do pacote ÷ peças. Ex.: R$ 9,00 ÷ 5 = **R$ 1,80** |
| Por unidade | custo unitário (ou custo total ÷ quantidade) |
| Personalizado | custo total ÷ quantidade, na unidade escolhida |

Preço de venda, com `base = custo dos materiais + custo adicional + despesas fixas` e `p = soma das despesas % sobre a venda`:

- **Markup** (lucro sobre o custo): `preço = base × (1 + markup) ÷ (1 − p)`. Custo R$ 20, markup 100% → **R$ 40,00**
- **Margem** (lucro sobre a venda): `preço = base ÷ (1 − margem − p)`. Custo R$ 20, margem 50% → **R$ 40,00**

As despesas percentuais (cartão, marketplace, impostos) entram no divisor, e não são somadas ao custo, para o lucro desejado continuar existindo depois das taxas. O sistema bloqueia divisão por zero e margem + despesas ≥ 100%. O preço pode ser definido manualmente, e qualquer mudança de custo de material recalcula os produtos que o usam e grava o histórico.

## Publicar no Easypanel

1. **Crie um projeto** no Easypanel (ex.: `semijoias`).
2. **Banco de dados**: clique em *+ Service → Postgres*, nome `db`. Depois de criado, copie a **Internal Connection URL** (algo como `postgres://postgres:SENHA@semijoias_db:5432/semijoias`).
3. **Aplicativo**: *+ Service → App*, nome `app`.
   - *Source*: GitHub → `taylondavila/semijoias-precificacao`, branch `main` (se o repositório for privado, conecte sua conta GitHub em *Settings → GitHub* do Easypanel).
   - *Build*: **Dockerfile**, caminho `Dockerfile`.
4. **Environment** do app (cole e ajuste):
   ```
   APP_ENV=production
   APP_DEBUG=false
   APP_URL=https://SEU-DOMINIO
   DB_CONNECTION=pgsql
   DB_URL=COLE_AQUI_A_INTERNAL_CONNECTION_URL
   LOG_CHANNEL=stderr
   SEED_DEMO=false
   ```
   `APP_KEY` é opcional: se não for informada, o container gera uma e guarda no volume abaixo. Use `SEED_DEMO=true` só se quiser dados de exemplo (login `demo@semijoias.app` / `demo12345`), e volte para `false` depois.
5. **Mounts**: adicione um *Volume* com nome `storage` e caminho `/var/www/html/storage` (guarda fotos, logotipo e a chave do app).
6. **Domains**: aponte o domínio para a **porta 80**.
7. Clique em **Deploy**. Na primeira subida o container cria as tabelas sozinho. Acesse o domínio e clique em *Cadastre-se*.

Atualizações: cada novo commit na branch `main` pode ser publicado com *Deploy* (ou ative o auto deploy no Easypanel).

## Rodar localmente

```bash
# API (precisa de PHP 8.3+ e PostgreSQL)
cd backend
cp .env.example .env   # ajuste DB_* e rode: php artisan key:generate
composer install
php artisan migrate --seed   # --seed cria a loja demo
php artisan storage:link
php artisan serve            # http://localhost:8000

# Telas
cd frontend
npm install
npm run dev                  # http://localhost:5173 (redireciona /api para a porta 8000)
```

Testes: `cd backend && php artisan test` (usa o banco `semijoias_test`) e `cd frontend && npx vitest run`.

## API (para o futuro app de celular)

Login: `POST /api/login` com `email`, `password`, `device_name` → devolve `token`. Envie `Authorization: Bearer TOKEN` nas demais rotas.

Principais rotas: `/api/materials`, `/api/products` (com `components` e `expense_ids`), `/api/pricing/calculate`, `/api/stock`, `/api/stock/movements`, `/api/productions`, `/api/price-table` (+ `/export` e `/bulk-update`), `/api/dashboard`, `/api/reports/{custo|preco|lucro|materiais|estoque|rentaveis|margem_baixa|historico}`, `/api/finance/{summary|entries|categories}`, `/api/sales` (vendas presenciais, + `/{id}/cancel`), `/api/settings`, `/api/categories`, `/api/units`, `/api/suppliers`, `/api/expenses`.
