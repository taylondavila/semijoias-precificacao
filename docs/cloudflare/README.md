# Domínios próprios das lojas pela Cloudflare

Com a Cloudflare for SaaS, cada cliente aponta o próprio domínio (ex.: `www.lojadela.com.br`) para um endereço único. A Cloudflare emite o HTTPS sozinha e o Easypanel continua com um domínio só. Ninguém precisa cadastrar os domínios à mão.

```
www.lojadela.com.br ──CNAME──> lojas.SEUDOMINIO ──Cloudflare (HTTPS + Worker)──> app no Easypanel
```

## O que precisa ter

- Uma conta na Cloudflare, que pode ser gratuita.
- Um domínio seu na Cloudflare, por exemplo `seudominio.com.br`. No Registro.br, troque os servidores DNS para os que a Cloudflare indicar.
- Um cartão cadastrado na Cloudflare, porque a Cloudflare for SaaS exige forma de pagamento.
  - Os 100 primeiros domínios de clientes são grátis. Depois, cada um custa US$ 0,10 por mês.
  - O Worker gratuito aguenta 100 mil visitas por dia. O plano pago custa US$ 5 por mês e cobre 10 milhões de visitas.

## Passo a passo (uma vez só)

1. **Registro de origem.** Em DNS › Records, crie:
   - Tipo `A`, nome `origem`, conteúdo = IP do servidor do Easypanel, com proxy ligado (nuvem laranja).
   - Tipo `CNAME`, nome `lojas`, conteúdo `origem.seudominio.com.br`, com proxy ligado.
2. **Ligar a SaaS.** Em SSL/TLS › Custom Hostnames, ative a Cloudflare for SaaS e, em "Fallback Origin", coloque `origem.seudominio.com.br`.
3. **Worker.**
   - Em Workers & Pages › Create, crie um Worker e cole o conteúdo de [`worker.js`](worker.js).
   - Em Settings › Variables, adicione:
     - `ORIGIN_HOST` = `semijoias-app.1l7ic4.easypanel.host`
     - `PROXY_SECRET`, do tipo Secret, com uma senha longa qualquer.
   - Em Settings › Domains & Routes › Add route, crie a rota `*/*` na zona `seudominio.com.br`.
4. **Token da API.** Em My Profile › API Tokens › Create Token › Custom token, dê a permissão Zone › SSL and Certificates › Edit, só para a zona `seudominio.com.br`.
5. **Variáveis no Easypanel** (serviço `app` › Environment). Depois de salvar, faça Deploy.
   - `CLOUDFLARE_API_TOKEN` = o token do passo 4
   - `CLOUDFLARE_ZONE_ID` = o Zone ID, que aparece na página Overview da zona
   - `STORE_CNAME_TARGET` = `lojas.seudominio.com.br`
   - `STORE_PROXY_SECRET` = a mesma senha do `PROXY_SECRET` do Worker

## Para cada cliente

1. Ela cadastra o domínio no painel, em Configurações › Loja virtual › Domínio próprio. O sistema registra o domínio na Cloudflare sozinho.
2. Ela cria no DNS do domínio dela: `CNAME` `www` → `lojas.seudominio.com.br`.
3. Ela clica em **Verificar domínio**. Quando a Cloudflare ativar o domínio e o HTTPS, a loja passa a abrir nele.

Use sempre o domínio com `www` (ou outro subdomínio, como `loja.`). O domínio sem `www`, como `lojadela.com.br`, não pode apontar por CNAME no Registro.br. Para quem digitar sem `www`, use o redirecionamento do próprio provedor do domínio.
