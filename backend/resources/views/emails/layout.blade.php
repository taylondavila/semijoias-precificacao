@php($brand = '#6e102d')
<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>{{ $subject }}</title>
</head>
<body style="margin:0;padding:0;background:#f6efe9;font-family:Arial,Helvetica,sans-serif;color:#2b1a1d;">
<div style="display:none;max-height:0;overflow:hidden;">@yield('preheader')</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6efe9;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #ead9cf;">
<tr><td style="background:#3e0a19;padding:22px 28px;text-align:center;border-bottom:3px solid #d4a24c;">
@if($store['logo'])
<a href="{{ $store['url'] }}"><img src="{{ $store['logo'] }}" alt="{{ $store['name'] }}" height="48" style="height:48px;max-width:220px;border:0;"></a>
@else
<a href="{{ $store['url'] }}" style="font-family:Georgia,'Times New Roman',serif;font-size:26px;color:#f8dd91;text-decoration:none;">{{ $store['name'] }}</a>
@endif
</td></tr>
<tr><td style="padding:30px 28px 10px;">
@yield('content')
</td></tr>
<tr><td style="padding:18px 28px 26px;border-top:1px solid #f0e4dc;font-size:12px;line-height:18px;color:#7b6669;text-align:center;">
<strong style="color:#3e0a19;">{{ $store['name'] }}</strong><br>
@if($store['whatsapp'])WhatsApp: <a href="https://wa.me/{{ str_starts_with($store['whatsapp'], '55') ? $store['whatsapp'] : '55'.$store['whatsapp'] }}" style="color:{{ $brand }};">{{ preg_replace('/^(?:55)?(\d{2})(\d{4,5})(\d{4})$/', '($1) $2-$3', $store['whatsapp']) }}</a>@endif
@if($store['whatsapp'] && $store['contact_email']) · @endif
@if($store['contact_email'])<a href="mailto:{{ $store['contact_email'] }}" style="color:{{ $brand }};">{{ $store['contact_email'] }}</a>@endif
@if($store['instagram'])<br>Instagram: {{ '@'.ltrim($store['instagram'], '@') }}@endif
<br><a href="{{ $store['url'] }}" style="color:{{ $brand }};">Visitar a loja</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
