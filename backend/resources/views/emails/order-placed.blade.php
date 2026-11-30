@extends('emails.layout')
@section('preheader')Recebemos seu pedido {{ $order->number }}. Confira os detalhes e o pagamento.@endsection
@section('content')
@php($first = explode(' ', trim($order->customer_name))[0])
@php($pay = $order->payment_data ?? [])
<h1 style="font-family:Georgia,'Times New Roman',serif;font-size:26px;color:#3e0a19;margin:0 0 10px;">Olá, {{ $first }}! Recebemos seu pedido.</h1>
<p style="font-size:15px;line-height:23px;margin:0 0 6px;">Obrigada por comprar com a gente. Suas peças já estão reservadas.</p>
@if($order->status === 'aguardando_pagamento')
  @if($order->payment_method === 'pix' && !empty($pay['pix_qr_code']))
    <p style="font-size:15px;line-height:23px;margin:14px 0 0;"><strong>Falta só o Pix.</strong> Use o código abaixo no app do seu banco (Pix Copia e Cola) ou abra o pedido para ver o QR Code.</p>
    <p style="font-family:'Courier New',monospace;font-size:12px;word-break:break-all;background:#fcf6f1;border:1px dashed #d4a24c;border-radius:8px;padding:10px 12px;">{{ $pay['pix_qr_code'] }}</p>
    @include('emails.partials.button', ['href' => $url, 'label' => 'Ver QR Code e pagar'])
  @elseif($order->payment_method === 'boleto' && !empty($pay['boleto_url']))
    <p style="font-size:15px;line-height:23px;margin:14px 0 0;"><strong>Seu boleto está pronto.</strong> A compensação leva até 3 dias úteis.</p>
    @if(!empty($pay['boleto_line']))<p style="font-family:'Courier New',monospace;font-size:12px;word-break:break-all;background:#fcf6f1;border:1px dashed #d4a24c;border-radius:8px;padding:10px 12px;">{{ $pay['boleto_line'] }}</p>@endif
    @include('emails.partials.button', ['href' => $pay['boleto_url'], 'label' => 'Abrir boleto'])
  @elseif($order->payment_method === 'cartao' && !empty($pay['checkout_url']))
    <p style="font-size:15px;line-height:23px;margin:14px 0 0;">Se você ainda não concluiu o pagamento com cartão, é só continuar pelo botão abaixo. Se já pagou, avisaremos assim que for aprovado.</p>
    @include('emails.partials.button', ['href' => $pay['checkout_url'], 'label' => 'Pagar com cartão'])
  @else
    @if($instructions)<p style="font-size:15px;line-height:23px;margin:14px 0 0;">{{ $instructions }}</p>@endif
    @include('emails.partials.button', ['href' => $url, 'label' => 'Ver meu pedido'])
  @endif
  @if($order->expires_at)<p style="font-size:13px;color:#7b6669;margin:0 0 14px;text-align:center;">A reserva das peças vale até {{ $order->expires_at->timezone('America/Sao_Paulo')->format('d/m/Y \à\s H:i') }}.</p>@endif
@else
  @include('emails.partials.button', ['href' => $url, 'label' => 'Ver meu pedido'])
@endif
@include('emails.partials.summary', ['order' => $order])
@endsection
