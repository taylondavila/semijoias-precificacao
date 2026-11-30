<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\StoreBanner;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

/** Banners da página inicial da loja (painel). */
class BannerController extends Controller
{
    private function rules(): array
    {
        return [
            'title' => ['nullable', 'string', 'max:80'],
            'highlight' => ['nullable', 'string', 'max:40'],
            'subtitle' => ['nullable', 'string', 'max:160'],
            'button_label' => ['nullable', 'string', 'max:30'],
            'link' => ['nullable', 'string', 'max:200', 'regex:#^(/|https://)#'],
            'active' => ['nullable', 'boolean'],
            'starts_at' => ['nullable', 'date'],
            'ends_at' => ['nullable', 'date', function ($attr, $value, $fail) {
                $start = request('starts_at');
                if ($value && $start && strtotime($value) <= strtotime($start)) {
                    $fail('O fim deve ser depois do início.');
                }
            }],
        ];
    }

    private const IMAGE = ['image', 'mimes:jpg,jpeg,png,webp', 'max:4096', 'dimensions:min_width=600,min_height=200'];

    public function index()
    {
        return StoreBanner::query()->orderBy('position')->orderBy('id')->get();
    }

    public function store(Request $request)
    {
        $data = $request->validate([...$this->rules(), 'image' => ['required', ...self::IMAGE], 'mobile_image' => ['nullable', ...self::IMAGE]],
            ['image.dimensions' => 'Use uma imagem de pelo menos 600 × 200 px (ideal: 1920 × 600).', 'link.regex' => 'O link deve começar com / (página da loja) ou https://.']);
        abort_if(StoreBanner::query()->count() >= 10, 422, 'Limite de 10 banners. Remova um antes de criar outro.');
        $b = new StoreBanner(collect($data)->except(['image', 'mobile_image'])->all());
        $b->active = $request->boolean('active', true);
        $b->position = (int) StoreBanner::query()->max('position') + 1;
        $b->image_path = $request->file('image')->store('banners', 'public');
        if ($request->hasFile('mobile_image')) {
            $b->mobile_image_path = $request->file('mobile_image')->store('banners', 'public');
        }
        $b->save();

        return response()->json($b, 201);
    }

    public function update(Request $request, int $id)
    {
        $b = StoreBanner::query()->findOrFail($id);
        $b->update($request->validate($this->rules(), ['link.regex' => 'O link deve começar com / (página da loja) ou https://.']));

        return $b;
    }

    /** Troca a imagem (computador) ou a versão para celular; `remove_mobile` volta a usar a mesma. */
    public function image(Request $request, int $id)
    {
        $b = StoreBanner::query()->findOrFail($id);
        $request->validate(['variant' => ['required', 'in:desktop,mobile'], 'image' => ['required_without:remove', ...self::IMAGE], 'remove' => ['nullable', 'boolean']],
            ['image.dimensions' => 'Use uma imagem de pelo menos 600 × 200 px.']);
        $field = $request->input('variant') === 'mobile' ? 'mobile_image_path' : 'image_path';
        if ($request->boolean('remove')) {
            abort_if($field === 'image_path', 422, 'A imagem principal é obrigatória.');
        }
        $old = $b->{$field};
        $b->{$field} = $request->boolean('remove') ? null : $request->file('image')->store('banners', 'public');
        $b->save();
        if ($old) {
            Storage::disk('public')->delete($old);
        }

        return $b;
    }

    public function reorder(Request $request)
    {
        $ids = $request->validate(['ids' => ['required', 'array', 'max:10'], 'ids.*' => ['integer']])['ids'];
        DB::transaction(function () use ($ids) {
            foreach (array_values($ids) as $i => $id) {
                StoreBanner::query()->whereKey($id)->update(['position' => $i + 1]);
            }
        });

        return $this->index();
    }

    public function destroy(int $id)
    {
        $b = StoreBanner::query()->findOrFail($id);
        Storage::disk('public')->delete(array_filter([$b->image_path, $b->mobile_image_path]));
        $b->delete();

        return response()->noContent();
    }
}
