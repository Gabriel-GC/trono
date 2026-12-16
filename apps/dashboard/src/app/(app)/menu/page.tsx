"use client";

import { MenuImportModal } from "@/components/menu/menu-import-modal";
import {
  formatCents,
  toCents,
  type CategoryDTO,
  type ProductDTO,
} from "@trono/shared";
import { useState, type FormEvent } from "react";
import { errorMessage } from "@/lib/api";
import {
  useCategories,
  useCreateCategory,
  useCreateProduct,
  useDeleteCategory,
  useDeleteProduct,
  useProducts,
  useUpdateCategory,
  useUpdateProduct,
} from "@/lib/queries";
import { useTenant } from "@/lib/tenant-context";

export default function MenuPage() {
  const [importOpen, setImportOpen] = useState(false);
  const { can } = useTenant();
  const categories = useCategories();
  const products = useProducts();
  const canManage = can("menu:manage");

  if (categories.isPending || products.isPending)
    return <p className="text-sm text-gray-600">Carregando...</p>;
  if (categories.error)
    return (
      <p className="text-sm text-red-700">{errorMessage(categories.error)}</p>
    );
  if (products.error)
    return (
      <p className="text-sm text-red-700">{errorMessage(products.error)}</p>
    );

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold">Cardápio</h1>
      {can("menu:manage") && (
        <button
          type="button"
          onClick={() => setImportOpen(true)}
          className="rounded-lg bg-[#C5A059] px-4 py-2 text-sm font-bold text-[#0B1320] shadow-sm transition hover:bg-[#B08D47]"
        >
          Importar Excel / CSV
        </button>
      )}
      {canManage && <NewCategoryForm nextPosition={categories.data.length} />}
      {categories.data.length === 0 && (
        <p className="text-sm text-gray-600">Nenhuma categoria cadastrada.</p>
      )}
      {categories.data.map((c) => (
        <CategorySection
          key={c.id}
          category={c}
          categories={categories.data}
          products={products.data.filter((p) => p.categoryId === c.id)}
          canManage={canManage}
        />
      ))}
      {can("menu:manage") && (
        <MenuImportModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
        />
      )}
    </div>
  );
}

function NewCategoryForm({ nextPosition }: { nextPosition: number }) {
  const create = useCreateCategory();
  const [name, setName] = useState("");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    await create.mutateAsync({ name, position: nextPosition });
    setName("");
  }

  return (
    <form onSubmit={onSubmit} className="card flex flex-wrap items-end gap-2">
      <div className="flex-1">
        <label className="label">Nova categoria</label>
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={80}
        />
      </div>
      <button className="btn-primary" disabled={create.isPending}>
        Adicionar
      </button>
      {create.error && (
        <p className="w-full text-sm text-red-700">
          {errorMessage(create.error)}
        </p>
      )}
    </form>
  );
}

function CategorySection({
  category,
  categories,
  products,
  canManage,
}: {
  category: CategoryDTO;
  categories: CategoryDTO[];
  products: ProductDTO[];
  canManage: boolean;
}) {
  const update = useUpdateCategory();
  const remove = useDeleteCategory();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const error = update.error ?? remove.error;

  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {editing ? (
          <>
            <input
              className="input w-64"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button
              className="btn-primary"
              onClick={async () => {
                await update.mutateAsync({ id: category.id, name });
                setEditing(false);
              }}
            >
              Salvar
            </button>
            <button className="btn" onClick={() => setEditing(false)}>
              Cancelar
            </button>
          </>
        ) : (
          <h2 className="text-lg font-semibold">
            {category.name}{" "}
            {!category.isActive && (
              <span className="text-sm text-gray-500">(inativa)</span>
            )}
          </h2>
        )}
        {canManage && !editing && (
          <div className="ml-auto flex gap-2">
            <button className="btn" onClick={() => setEditing(true)}>
              Renomear
            </button>
            <button
              className="btn"
              onClick={() =>
                update.mutate({ id: category.id, isActive: !category.isActive })
              }
            >
              {category.isActive ? "Desativar" : "Ativar"}
            </button>
            <button
              className="btn-danger"
              onClick={() => {
                if (confirm(`Excluir a categoria "${category.name}"?`))
                  remove.mutate(category.id);
              }}
            >
              Excluir
            </button>
          </div>
        )}
      </div>
      {error && <p className="text-sm text-red-700">{errorMessage(error)}</p>}

      <table className="w-full text-sm">
        <thead className="bg-gray-100 text-left">
          <tr>
            <th className="p-2">Produto</th>
            <th className="p-2">Descrição</th>
            <th className="p-2">Preço</th>
            <th className="p-2">Disponível</th>
            {canManage && <th className="p-2" />}
          </tr>
        </thead>
        <tbody>
          {products.map((p) => (
            <ProductRow
              key={p.id}
              product={p}
              categories={categories}
              canManage={canManage}
            />
          ))}
          {products.length === 0 && (
            <tr>
              <td colSpan={5} className="p-2 text-gray-500">
                Sem produtos.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {canManage && (
        <NewProductForm
          categoryId={category.id}
          nextPosition={products.length}
        />
      )}
    </section>
  );
}

function ProductRow({
  product,
  categories,
  canManage,
}: {
  product: ProductDTO;
  categories: CategoryDTO[];
  canManage: boolean;
}) {
  const update = useUpdateProduct();
  const remove = useDeleteProduct();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(product.name);
  const [description, setDescription] = useState(product.description ?? "");
  const [price, setPrice] = useState(
    (product.priceCents / 100).toFixed(2).replace(".", ","),
  );
  const [categoryId, setCategoryId] = useState(product.categoryId);
  const [localError, setLocalError] = useState<string | null>(null);
  const error =
    localError ??
    (update.error
      ? errorMessage(update.error)
      : remove.error
        ? errorMessage(remove.error)
        : null);

  async function save() {
    const priceCents = toCents(price);
    if (priceCents === null) return setLocalError("Preço inválido");
    setLocalError(null);
    await update.mutateAsync({
      id: product.id,
      name,
      description: description || null,
      priceCents,
      categoryId,
    });
    setEditing(false);
  }

  if (editing) {
    return (
      <tr className="border-t border-gray-200 align-top">
        <td className="p-2">
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <select
            className="input mt-1"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </td>
        <td className="p-2">
          <input
            className="input"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </td>
        <td className="p-2">
          <input
            className="input w-28"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </td>
        <td className="p-2" />
        <td className="space-x-2 p-2 whitespace-nowrap">
          <button
            className="btn-primary"
            onClick={save}
            disabled={update.isPending}
          >
            Salvar
          </button>
          <button className="btn" onClick={() => setEditing(false)}>
            Cancelar
          </button>
          {error && <p className="text-xs text-red-700">{error}</p>}
        </td>
      </tr>
    );
  }

  return (
    <tr className="border-t border-gray-200">
      <td className="p-2">{product.name}</td>
      <td className="p-2 text-gray-600">{product.description ?? "—"}</td>
      <td className="p-2">{formatCents(product.priceCents)}</td>
      <td className="p-2">
        <input
          type="checkbox"
          checked={product.isAvailable}
          disabled={!canManage || update.isPending}
          onChange={(e) =>
            update.mutate({ id: product.id, isAvailable: e.target.checked })
          }
        />
      </td>
      {canManage && (
        <td className="space-x-2 p-2 text-right whitespace-nowrap">
          <button className="btn" onClick={() => setEditing(true)}>
            Editar
          </button>
          <button
            className="btn-danger"
            onClick={() => {
              if (confirm(`Excluir "${product.name}"?`))
                remove.mutate(product.id);
            }}
          >
            Excluir
          </button>
          {error && <p className="text-xs text-red-700">{error}</p>}
        </td>
      )}
    </tr>
  );
}

function NewProductForm({
  categoryId,
  nextPosition,
}: {
  categoryId: string;
  nextPosition: number;
}) {
  const create = useCreateProduct();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const priceCents = toCents(price);
    if (priceCents === null)
      return setLocalError("Preço inválido (ex.: 12,50)");
    setLocalError(null);
    await create.mutateAsync({
      categoryId,
      name,
      description: description || null,
      priceCents,
      position: nextPosition,
    });
    setName("");
    setDescription("");
    setPrice("");
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-wrap items-end gap-2 border-t border-gray-200 pt-3"
    >
      <div className="flex-1">
        <label className="label">Novo produto</label>
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={120}
        />
      </div>
      <div className="flex-1">
        <label className="label">Descrição</label>
        <input
          className="input"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={500}
        />
      </div>
      <div>
        <label className="label">Preço (R$)</label>
        <input
          className="input w-28"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="0,00"
          required
          inputMode="decimal"
        />
      </div>
      <button className="btn-primary" disabled={create.isPending}>
        Adicionar
      </button>
      {(localError ?? create.error) && (
        <p className="w-full text-sm text-red-700">
          {localError ?? errorMessage(create.error)}
        </p>
      )}
    </form>
  );
}
