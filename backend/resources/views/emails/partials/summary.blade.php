@php($o = $order)
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #f0e4dc;border-radius:10px;margin:8px 0 6px;">
<tr><td style="padding:14px 16px;background:#fcf6f1;border-bottom:1px solid #f0e4dc;font-size:14px;">
<strong>Pedido #{{ $o->number }}</strong> <span style="color:#7b6669;">· {{ $o->created_at?->timezone('America/Sao_Paulo')->format('d/m/Y H:i') }}</span>
</td></tr>
@foreach($o->items as $i)
<tr><td style="padding:10px 16px;border-bottom:1px solid #f6ede7;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
@if($i->image && str_starts_with($i->image, 'http'))<td width="56" style="padding-right:12px;"><img src="{{ $i->image }}" alt="" width="52" height="52" style="border-radius:6px;object-fit:cover;display:block;"></td>@endif
<td style="font-size:14px;">{{ $i->name }}<br><span style="color:#7b6669;font-size:12px;">Qtd: {{ $i->quantity }}@if($i->preorder) · sob encomenda @endif</span></td>
<td align="right" style="font-size:14px;white-space:nowrap;">{{ \App\Support\Brl::format($i->total) }}</td>
</tr></table>
</td></tr>
@endforeach
<tr><td style="padding:12px 16px;font-size:14px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;line-height:22px;">
<tr><td>Subtotal</td><td align="right">{{ \App\Support\Brl::format($o->subtotal) }}</td></tr>
@if((float) $o->discount > 0)<tr><td>Desconto ({{ $o->coupon_code }})</td><td align="right" style="color:#2f7d32;">– {{ \App\Support\Brl::format($o->discount) }}</td></tr>@endif
@if($o->gift_wrap)<tr><td>Embalagem para presente</td><td align="right">{{ \App\Support\Brl::format($o->gift_wrap_price) }}</td></tr>@endif
<tr><td>Frete ({{ $o->shipping_method }})</td><td align="right">{{ (float) $o->shipping_price > 0 ? \App\Support\Brl::format($o->shipping_price) : 'Grátis' }}</td></tr>
@if((float) $o->payment_discount > 0)<tr><td>Desconto no Pix</td><td align="right" style="color:#2f7d32;">– {{ \App\Support\Brl::format($o->payment_discount) }}</td></tr>@endif
<tr><td style="padding-top:8px;font-size:17px;"><strong>Total</strong></td><td align="right" style="padding-top:8px;font-size:17px;color:#6e102d;"><strong>{{ \App\Support\Brl::format($o->total) }}</strong></td></tr>
<tr><td colspan="2" style="color:#7b6669;font-size:12px;">{{ $o->payment_label }}@if($o->payment_method === 'cartao' && $o->installments > 1) em {{ $o->installments }}x sem juros @endif</td></tr>
</table>
</td></tr>
</table>
@if($showAddress ?? true)
<p style="font-size:13px;color:#7b6669;margin:10px 0 0;">Entrega em: {{ $o->street }}, {{ $o->address_number }}@if($o->complement) – {{ $o->complement }}@endif · {{ $o->district }} · {{ $o->city }}/{{ $o->state }} · CEP {{ preg_replace('/^(\d{5})-?(\d{3})$/', '$1-$2', $o->cep) }}</p>
@endif
