@extends('emails.layout')
@section('preheader')Link para criar uma nova senha. Vale por 60 minutos.@endsection
@section('content')
@php($first = explode(' ', trim($customer->name))[0])
<h1 style="font-family:Georgia,'Times New Roman',serif;font-size:26px;color:#3e0a19;margin:0 0 10px;">Redefinir sua senha</h1>
<p style="font-size:15px;line-height:23px;margin:0;">Olá, {{ $first }}. Recebemos um pedido para criar uma nova senha {{ ($panel ?? false) ? 'do seu acesso ao sistema de precificação' : 'da sua conta na '.$store['name'] }}. Clique no botão abaixo. O link vale por 60 minutos e só pode ser usado uma vez.</p>
@include('emails.partials.button', ['href' => $url, 'label' => 'Criar nova senha'])
<p style="font-size:13px;line-height:20px;color:#7b6669;margin:0 0 16px;">Se não foi você, pode ignorar este e-mail: sua senha continua a mesma.</p>
@endsection
