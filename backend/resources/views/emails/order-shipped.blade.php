@extends('emails.layout')
@section('preheader')Seu pedido {{ $order->number }} está a caminho.@endsection
@section('content')
@php($first = explode(' ', trim($order->customer_name))[0])
<h1 style="font-family:Georgia,'Times New Roman',serif;font-size:26px;color:#3e0a19;margin:0 0 10px;">Seu pedido está a caminho, {{ $first }}!</h1>
<p style="font-size:15px;line-height:23px;margin:0;">O pedido <strong>#{{ $order->number }}</strong> foi enviado por <strong>{{ $order->shipping_method }}</strong>@if($order->shipping_days) (prazo de {{ $order->shipping_days }})@endif.</p>
@if($order->tracking_code)
<p style="font-size:15px;line-height:23px;margin:14px 0 0;text-align:center;">Código de rastreio:<br><strong style="font-size:20px;letter-spacing:1px;color:#3e0a19;">{{ $order->tracking_code }}</strong></p>
@include('emails.partials.button', ['href' => 'https://rastreamento.correios.com.br/app/index.php?objeto='.urlencode($order->tracking_code), 'label' => 'Rastrear entrega'])
@else
@include('emails.partials.button', ['href' => $url, 'label' => 'Acompanhar pedido'])
@endif
@include('emails.partials.summary', ['order' => $order])
@endsection
