<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\FinanceCategory;
use App\Models\FinanceEntry;
use App\Support\Pricing;
use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Financeiro: contas a pagar e a receber, fluxo de caixa e resumo do período.
 * A data de referência de um lançamento é a do pagamento; se ainda está em
 * aberto, a do vencimento.
 */
class FinanceController extends Controller
{
    private const REF = 'coalesce(finance_entries.paid_at, finance_entries.due_date)';

    // ---------- Categorias ----------

    public function categories()
    {
        return FinanceCategory::query()->withCount('entries')->orderBy('kind')->orderBy('name')->get();
    }

    public function storeCategory(Request $request)
    {
        return response()->json(FinanceCategory::create($this->categoryData($request)), 201);
    }

    public function updateCategory(Request $request, int $id)
    {
        $cat = FinanceCategory::findOrFail($id);
        $cat->update($this->categoryData($request, $cat));

        return $cat;
    }

    public function destroyCategory(int $id)
    {
        FinanceCategory::findOrFail($id)->delete();

        return response()->noContent();
    }

    private function categoryData(Request $request, ?FinanceCategory $cat = null): array
    {
        $kind = $request->input('kind', $cat?->kind);

        return $request->validate([
            'name' => ['required', 'string', 'max:60', Rule::unique('finance_categories')->where('user_id', auth()->id())->where('kind', $kind)->ignore($cat?->id)],
            'kind' => [$cat ? 'sometimes' : 'required', Rule::in(FinanceCategory::KINDS)],
            'color' => ['nullable', 'regex:/^#[0-9a-fA-F]{6}$/'],
        ], ['name.unique' => 'Já existe uma categoria com esse nome.']);
    }

    // ---------- Lançamentos ----------

    public function index(Request $request)
    {
        $q = $this->filtered($request);
        $totals = (clone $q)->reorder()->selectRaw("
            coalesce(sum(case when kind = 'receita' then amount end), 0) as receitas,
            coalesce(sum(case when kind = 'despesa' then amount end), 0) as despesas,
            coalesce(sum(case when kind = 'receita' and paid_at is not null then amount end), 0) as recebido,
            coalesce(sum(case when kind = 'despesa' and paid_at is not null then amount end), 0) as pago
        ")->first();

        return [
            ...$q->with('category:id,name,color')->orderByRaw(self::REF.' desc')->orderByDesc('id')->paginate(50)->toArray(),
            'totals' => collect($totals?->getAttributes() ?? [])->map(fn ($v) => Pricing::str($v ?? 0, 2)),
        ];
    }

    private function filtered(Request $request): Builder
    {
        $q = FinanceEntry::query();
        if (in_array($k = $request->query('kind'), FinanceCategory::KINDS, true)) {
            $q->where('kind', $k);
        }
        match ($request->query('status')) {
            'pago' => $q->whereNotNull('paid_at'),
            'aberto' => $q->whereNull('paid_at'),
            'atrasado' => $q->whereNull('paid_at')->where('due_date', '<', today()),
            default => null,
        };
        // Atrasados aparecem sempre, sem filtro de período.
        if ($request->query('status') !== 'atrasado') {
            if ($from = $this->date($request->query('from'))) {
                $q->whereRaw(self::REF.' >= ?', [$from]);
            }
            if ($to = $this->date($request->query('to'))) {
                $q->whereRaw(self::REF.' <= ?', [$to]);
            }
        }
        if ($c = $request->query('category_id')) {
            $c === 'none' ? $q->whereNull('category_id') : $q->where('category_id', (int) $c);
        }
        if ($s = trim((string) $request->query('search'))) {
            $q->where(fn ($w) => $w->where('description', 'ilike', "%{$s}%")->orWhere('contact', 'ilike', "%{$s}%")->orWhere('notes', 'ilike', "%{$s}%"));
        }

        return $q;
    }

    private function date(mixed $v): ?string
    {
        return is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) ? $v : null;
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            ...$this->entryRules(),
            'kind' => ['required', Rule::in(FinanceCategory::KINDS)],
            'repeat' => ['nullable', 'integer', 'min:1', 'max:36'],
            'repeat_mode' => ['nullable', Rule::in(['mensal', 'parcelas'])],
        ]);
        $this->checkCategory($data);
        $n = (int) ($data['repeat'] ?? 1);
        $mode = $data['repeat_mode'] ?? 'mensal';
        unset($data['repeat'], $data['repeat_mode']);

        if ($n === 1) {
            return response()->json(FinanceEntry::create($data)->load('category:id,name,color'), 201);
        }

        // Parcelas dividem o valor (a diferença de centavos fica na 1ª); mensal repete o mesmo valor.
        $total = Pricing::d($data['amount']);
        $part = $mode === 'parcelas' ? $total->dividedBy($n, 2, RoundingMode::Down) : $total;
        $first = $mode === 'parcelas' ? $total->minus($part->multipliedBy($n - 1)) : $total;
        $series = (string) Str::uuid();
        $due = Carbon::parse($data['due_date']);
        $created = DB::transaction(function () use ($data, $n, $mode, $part, $first, $series, $due) {
            $out = [];
            for ($i = 0; $i < $n; $i++) {
                $out[] = FinanceEntry::create([
                    ...$data,
                    'description' => $mode === 'parcelas' ? "{$data['description']} (".($i + 1)."/{$n})" : $data['description'],
                    'amount' => (string) ($i === 0 ? $first : $part),
                    'due_date' => $due->copy()->addMonthsNoOverflow($i)->toDateString(),
                    'paid_at' => $i === 0 ? ($data['paid_at'] ?? null) : null,
                    'series_id' => $series, 'installment' => $i + 1, 'installments' => $n,
                ]);
            }

            return $out;
        });

        return response()->json($created[0]->load('category:id,name,color'), 201);
    }

    public function show(int $id)
    {
        return FinanceEntry::with('category:id,name,color', 'order:id,number,status', 'sale:id,number,status')->findOrFail($id);
    }

    public function update(Request $request, int $id)
    {
        $entry = $this->editable($id);
        $data = $request->validate([...$this->entryRules(), 'kind' => ['sometimes', Rule::in(FinanceCategory::KINDS)]]);
        $this->checkCategory([...$data, 'kind' => $data['kind'] ?? $entry->kind]);
        $entry->update($data);

        return $entry->load('category:id,name,color');
    }

    public function destroy(Request $request, int $id)
    {
        $entry = $this->editable($id);
        // Com ?series=1 apaga também as próximas parcelas ainda em aberto.
        if ($request->boolean('series') && $entry->series_id) {
            FinanceEntry::where('series_id', $entry->series_id)->whereNull('paid_at')->where('due_date', '>=', $entry->due_date)->delete();
        }
        $entry->delete();

        return response()->noContent();
    }

    public function pay(Request $request, int $id)
    {
        $entry = $this->editable($id, true);
        $data = $request->validate([
            'paid_at' => ['nullable', 'date_format:Y-m-d'],
            'payment_method' => ['nullable', Rule::in(array_keys(FinanceEntry::PAYMENT_METHODS))],
        ]);
        $entry->update(['paid_at' => $data['paid_at'] ?? today()->toDateString(), 'payment_method' => $data['payment_method'] ?? $entry->payment_method]);

        return $entry->load('category:id,name,color');
    }

    public function unpay(int $id)
    {
        $entry = $this->editable($id, true);
        $entry->update(['paid_at' => null]);

        return $entry->load('category:id,name,color');
    }

    /** Lançamentos automáticos não são editados à mão; parcelas de venda presencial podem ser marcadas como recebidas. */
    private function editable(int $id, bool $payment = false): FinanceEntry
    {
        $entry = FinanceEntry::findOrFail($id);
        abort_if($entry->source === 'pedido', 422, 'Este lançamento vem de um pedido da loja. Para mudar, altere o status do pedido.');
        abort_if($entry->source === 'venda' && ! $payment, 422, 'Este lançamento vem de uma venda presencial. Para mudar, cancele a venda em Vendas Presenciais.');

        return $entry;
    }

    private function entryRules(): array
    {
        return [
            'description' => ['required', 'string', 'max:160'],
            'category_id' => ['nullable', Owned::exists('finance_categories')],
            'amount' => ['required', 'numeric', 'gt:0', 'max:9999999999'],
            'due_date' => ['required', 'date_format:Y-m-d'],
            'paid_at' => ['nullable', 'date_format:Y-m-d'],
            'payment_method' => ['nullable', Rule::in(array_keys(FinanceEntry::PAYMENT_METHODS))],
            'contact' => ['nullable', 'string', 'max:120'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ];
    }

    private function checkCategory(array $data): void
    {
        if (! empty($data['category_id']) && FinanceCategory::whereKey($data['category_id'])->value('kind') !== $data['kind']) {
            abort(response()->json(['message' => 'A categoria não combina com o tipo do lançamento.', 'errors' => ['category_id' => ['A categoria não combina com o tipo do lançamento.']]], 422));
        }
    }

    // ---------- Resumo ----------

    public function summary(Request $request)
    {
        $from = $this->date($request->query('from')) ?? today()->startOfMonth()->toDateString();
        $to = $this->date($request->query('to')) ?? today()->endOfMonth()->toDateString();
        $today = today()->toDateString();

        $sum = fn (Builder $q) => Pricing::d($q->sum('amount') ?: 0);
        $paidIn = fn (string $kind) => FinanceEntry::where('kind', $kind)->whereBetween('paid_at', [$from, $to]);
        $openIn = fn (string $kind) => FinanceEntry::where('kind', $kind)->whereNull('paid_at')->whereBetween('due_date', [$from, $to]);
        $overdue = fn (string $kind) => FinanceEntry::where('kind', $kind)->whereNull('paid_at')->where('due_date', '<', $today);

        $received = $sum($paidIn('receita'));
        $paid = $sum($paidIn('despesa'));
        $toReceive = $sum($openIn('receita'));
        $toPay = $sum($openIn('despesa'));

        // Saldo acumulado até o fim do período (tudo que foi recebido − pago).
        $cash = FinanceEntry::query()->whereNotNull('paid_at')->where('paid_at', '<=', $to)
            ->selectRaw("coalesce(sum(case when kind = 'receita' then amount else -amount end), 0) as v")->value('v');

        $byCategory = fn (string $kind) => FinanceEntry::query()->leftJoin('finance_categories as c', 'c.id', '=', 'finance_entries.category_id')
            ->where('finance_entries.kind', $kind)->whereBetween('finance_entries.paid_at', [$from, $to])
            ->groupBy('c.id', 'c.name', 'c.color')->selectRaw('c.id, c.name, c.color, sum(finance_entries.amount) as total, count(*) as n')
            ->orderByDesc('total')->get()
            ->map(fn ($r) => ['id' => $r->id, 'name' => $r->name ?? 'Sem categoria', 'color' => $r->color, 'total' => Pricing::str($r->total, 2), 'count' => (int) $r->n]);

        // Últimos 12 meses até o fim do período (pelo pagamento).
        $end = Carbon::parse($to)->startOfMonth();
        $start = $end->copy()->subMonths(11);
        $rows = FinanceEntry::query()->whereNotNull('paid_at')->whereBetween('paid_at', [$start->toDateString(), $end->copy()->endOfMonth()->toDateString()])
            ->selectRaw("to_char(paid_at, 'YYYY-MM') as ym, kind, sum(amount) as total")->groupBy('ym', 'kind')->get();
        $months = [];
        for ($m = $start->copy(); $m->lte($end); $m->addMonth()) {
            $ym = $m->format('Y-m');
            $in = Pricing::d($rows->first(fn ($r) => $r->ym === $ym && $r->kind === 'receita')?->total ?? 0);
            $out = Pricing::d($rows->first(fn ($r) => $r->ym === $ym && $r->kind === 'despesa')?->total ?? 0);
            $months[] = ['month' => $ym, 'receitas' => Pricing::str($in, 2), 'despesas' => Pricing::str($out, 2), 'saldo' => Pricing::str($in->minus($out), 2)];
        }

        $upcoming = FinanceEntry::with('category:id,name,color')->whereNull('paid_at')
            ->whereBetween('due_date', [$today, today()->addDays(7)->toDateString()])->orderBy('due_date')->limit(10)->get();

        $storeSales = FinanceEntry::where('source', 'pedido')->whereBetween('paid_at', [$from, $to]);
        $inPerson = FinanceEntry::where('source', 'venda')->whereBetween('paid_at', [$from, $to]);

        return [
            'period' => ['from' => $from, 'to' => $to],
            'cards' => [
                'received' => Pricing::str($received, 2),
                'paid' => Pricing::str($paid, 2),
                'result' => Pricing::str($received->minus($paid), 2),
                'margin' => $received->isPositive() ? Pricing::str($received->minus($paid)->multipliedBy(100)->dividedBy($received, 2, RoundingMode::HalfUp), 2) : null,
                'to_receive' => Pricing::str($toReceive, 2),
                'to_pay' => Pricing::str($toPay, 2),
                'forecast' => Pricing::str($received->plus($toReceive)->minus($paid)->minus($toPay), 2),
                'cash_balance' => Pricing::str($cash ?? 0, 2),
                'overdue_receive' => Pricing::str($sum($overdue('receita')), 2),
                'overdue_pay' => Pricing::str($sum($overdue('despesa')), 2),
                'overdue_count' => FinanceEntry::whereNull('paid_at')->where('due_date', '<', $today)->count(),
                'store_sales' => Pricing::str($sum(clone $storeSales), 2),
                'store_orders' => (clone $storeSales)->count(),
                'in_person_sales' => Pricing::str((clone $inPerson)->sum('amount') ?: 0, 2),
                'in_person_count' => (clone $inPerson)->distinct()->count('sale_id'),
            ],
            'expenses_by_category' => $byCategory('despesa'),
            'income_by_category' => $byCategory('receita'),
            'months' => $months,
            'upcoming' => $upcoming,
        ];
    }
}
