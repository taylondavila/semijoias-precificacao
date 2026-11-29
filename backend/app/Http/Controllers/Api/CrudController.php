<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;

/** CRUD genérico para cadastros simples (categorias, unidades, fornecedores, despesas). */
abstract class CrudController extends Controller
{
    /** @var class-string<\Illuminate\Database\Eloquent\Model> */
    protected string $model;

    protected string $orderBy = 'name';

    abstract protected function rules(Request $request, ?int $id = null): array;

    public function index(Request $request)
    {
        $q = $this->model::query()->orderBy($this->orderBy);
        if ($s = $request->query('search')) {
            $q->where('name', 'ilike', "%{$s}%");
        }

        return $q->get();
    }

    public function store(Request $request)
    {
        return response()->json($this->model::create($request->validate($this->rules($request))), 201);
    }

    public function show(int $id)
    {
        return $this->model::findOrFail($id);
    }

    public function update(Request $request, int $id)
    {
        $item = $this->model::findOrFail($id);
        $item->update($request->validate($this->rules($request, $id)));

        return $item;
    }

    public function destroy(int $id)
    {
        try {
            $this->model::findOrFail($id)->delete();
        } catch (QueryException) {
            return response()->json(['message' => 'Não é possível excluir: o registro está em uso.'], 409);
        }

        return response()->noContent();
    }
}
