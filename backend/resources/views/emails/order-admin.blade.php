@extends('emails.layout')
@section('preheader')Novo pedido {{ $order->number }} de {{ $order->customer_name }}.@endsection
@section('content')
<h1 style="font-family:Georgia,'Times New Roman',serif;font-size:26px;color:#3e0a19;margin:0 0 10px;">Novo pedido na loja!</h1>
<p style="font-size:15px;line-height:23px;margin:0;"><strong>{{ $order->customer_name }}</strong> fez o pedido <strong>#{{ $order->number }}</strong> ({{ $order->payment_label }}).<br>
{{ $order->customer_email }} · WhatsApp {{ preg_replace('/(\d{2})(\d{4,5})(\d{4})/', '($1) $2-$3', $order->customer_phone) }}</p>
<p style="font-size:13px;color:#7b6669;margin:8px 0 0;">@if($order->status === 'aguardando_pagamento')Aguardando pagamento. Quando o pagamento for aprovado, o estoque baixa sozinho (Mercado Pago) ou ao marcar como pago no painel.@else{{ $order->status_label }}@endif</p>
@include('emails.partials.button', ['href' => $url, 'label' => 'Abrir pedidos no painel'])
@include('emails.partials.summary', ['order' => $order])
@endsection
