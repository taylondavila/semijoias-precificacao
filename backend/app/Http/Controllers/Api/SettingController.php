<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Setting;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

class SettingController extends Controller
{
    public function show()
    {
        return Setting::current();
    }

    public function update(Request $request)
    {
        $data = $request->validate([
            'store_name' => ['required', 'string', 'max:120'],
            'currency' => ['required', 'string', 'size:3'],
            'default_method' => ['required', Rule::in(['markup', 'margem'])],
            'default_rate' => ['required', 'numeric', 'min:0', $request->input('default_method') === 'margem' ? 'lt:100' : 'max:100000'],
            'default_expense_pct' => ['required', 'numeric', 'min:0', 'lt:100'],
            'expected_margin' => ['required', 'numeric', 'min:0', 'lt:100'],
        ]);
        $s = Setting::current();
        $s->update($data);

        return $s;
    }

    public function logo(Request $request)
    {
        $request->validate(['logo' => ['required', 'image', 'max:2048']]);
        $s = Setting::current();
        if ($s->logo_path) {
            Storage::disk('public')->delete($s->logo_path);
        }
        $s->logo_path = $request->file('logo')->store('logos', 'public');
        $s->save();

        return $s;
    }
}
