@extends('emails.layout')
@section('preheader')Pagamento aprovado! Já estamos preparando o pedido {{ $order->number }}.@endsection
@section('content')
@php($first = explode(' ', trim($order->customer_name))[0])
<h1 style="font-family:Georgia,'Times New Roman',serif;font-size:26px;color:#3e0a19;margin:0 0 10px;">Pagamento aprovado, {{ $first }}!</h1>
<p style="font-size:15px;line-height:23px;margin:0;">Seu pedido <strong>#{{ $order->number }}</strong> foi confirmado e já estamos separando suas peças com muito carinho. Assim que ele for postado, você recebe o código de rastreio por aqui.</p>
@include('emails.partials.button', ['href' => $url, 'label' => 'Acompanhar pedido'])
@include('emails.partials.summary', ['order' => $order])
@endsection
