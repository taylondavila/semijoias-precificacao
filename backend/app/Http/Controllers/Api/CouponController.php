<?php

namespace App\Http\Controllers\Api;

use App\Models\Coupon;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class CouponController extends CrudController
{
    protected string $model = Coupon::class;

    protected string $orderBy = 'code';

    public function index(Request $request)
    {
        return Coupon::query()->orderByDesc('active')->orderBy('code')->get();
    }

    protected function rules(Request $request, ?int $id = null): array
    {
        $request->merge(['code' => mb_strtoupper(trim((string) $request->input('code')))]);

        return [
            'code' => ['required', 'string', 'max:40', 'regex:/^[A-Z0-9_-]+$/', Rule::unique('coupons')->where('user_id', auth()->id())->ignore($id)],
            'type' => ['required', Rule::in(['percentual', 'fixo'])],
            'value' => ['required', 'numeric', 'gt:0', $request->input('type') === 'percentual' ? 'max:100' : 'max:99999'],
            'min_subtotal' => ['nullable', 'numeric', 'min:0'],
            'starts_at' => ['nullable', 'date'],
            'ends_at' => ['nullable', 'date', 'after_or_equal:starts_at'],
            'max_uses' => ['nullable', 'integer', 'min:1'],
            'active' => ['boolean'],
        ];
    }
}
