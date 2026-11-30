<?php

return [
    // E-mail da conta dona da loja. Se vazio, vale a primeira conta com a loja ativada nas configurações.
    'owner_email' => env('STORE_OWNER_EMAIL'),

    // Endereço público da loja (links dos e-mails e do Mercado Pago).
    'public_url' => env('STORE_PUBLIC_URL', env('APP_URL')),
];
