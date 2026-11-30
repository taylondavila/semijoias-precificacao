@extends('emails.layout')
@section('preheader')O pedido {{ $order->number }} foi cancelado.@endsection
@section('content')
@php($first = explode(' ', trim($order->customer_name))[0])
<h1 style="font-family:Georgia,'Times New Roman',serif;font-size:26px;color:#3e0a19;margin:0 0 10px;">Pedido cancelado</h1>
<p style="font-size:15px;line-height:23px;margin:0;">Olá, {{ $first }}. O pedido <strong>#{{ $order->number }}</strong> foi cancelado. Se o pagamento já tinha sido feito, o estorno segue as regras da forma de pagamento escolhida.</p>
<p style="font-size:15px;line-height:23px;margin:12px 0 0;">Ficou alguma dúvida? É só responder este e-mail ou falar com a gente pelo WhatsApp.</p>
@include('emails.partials.button', ['href' => $store['url'], 'label' => 'Voltar para a loja'])
@include('emails.partials.summary', ['order' => $order, 'showAddress' => false])
@endsection
