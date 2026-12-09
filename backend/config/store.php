<?php

return [
    // E-mail da conta dona da loja. Se vazio, vale a primeira conta com a loja ativada nas configurações.
    'owner_email' => env('STORE_OWNER_EMAIL'),

    // Endereço público da loja (links dos e-mails e do Mercado Pago).
    'public_url' => env('STORE_PUBLIC_URL', env('APP_URL')),

    // Domínios próprios das lojas pela Cloudflare for SaaS. Sem isso, cada domínio é adicionado à mão no Easypanel.
    'cloudflare' => [
        'token' => env('CLOUDFLARE_API_TOKEN'),
        'zone_id' => env('CLOUDFLARE_ZONE_ID'),
        // Endereço para onde o CNAME das clientes aponta (ex.: lojas.seudominio.com.br)
        'cname_target' => env('STORE_CNAME_TARGET'),
    ],

    // Chave combinada com o Worker da Cloudflare, que avisa qual domínio a cliente abriu.
    'proxy_secret' => env('STORE_PROXY_SECRET'),
];
