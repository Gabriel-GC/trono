'use client';

import {
  formatCents,
  toCents,
  type CategoryDTO,
  type ProductDTO,
  type StationDTO,
} from '@trono/shared';
import { useMemo, useState, type FormEvent } from 'react';
import { MenuImportModal } from '@/components/menu/menu-import-modal';
import { errorMessage } from '@/lib/api';
import {
  useCategories,
  useCreateCategory,
  useCreateProduct,
  useCreateStation,
  useDeleteCategory,
  useDeleteModifierGroup,
  useDeleteProduct,
  useModifierGroups,
  useProducts,
  useSaveModifierGroup,
  useStations,
  useToggleProductAvailability,
  useUpdateCategory,
  useUpdateProduct,
} from '@/lib/queries';
import { useTenant } from '@/lib/tenant-context';

type MenuTab = 'CATALOG' | 'MODIFIERS' | 'STATIONS';

interface DraftModifier {
  id?: string;
  name: string;
  priceInput: string;
  isAvailable: boolean;
}

type ProductWithStation = ProductDTO & { stationId?: string | null };
type CreateProductWithStation = Parameters<ReturnType<typeof useCreateProduct>['mutateAsync']>[0] & {
  stationId?: string | null;
};
type UpdateProductWithStation = Parameters<ReturnType<typeof useUpdateProduct>['mutateAsync']>[0] & {
  stationId?: string | null;
};

export default function MenuPage() {
  const { can } = useTenant();
  const canManage = can('menu:manage');

  const categories = useCategories();
  const products = useProducts();
  const stations = useStations();

  const [tab, setTab] = useState<MenuTab>('CATALOG');
  const [importOpen, setImportOpen] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  if (categories.isPending || products.isPending) {
    return (
      <div className="space-y-4">
        <div className="h-12 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" />
        <div className="h-64 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />
      </div>
    );
  }

  if (categories.error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        {errorMessage(categories.error)}
      </div>
    );
  }

  if (products.error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        {errorMessage(products.error)}
      </div>
    );
  }

  const allCategories = categories.data;
  const allProducts = products.data as ProductWithStation[];
  const allStations = stations.data ?? [];

  const availableCount = allProducts.filter((p) => p.isAvailable).length;

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0B1320]">
            Gestão de Cardápio
          </h1>
          <p className="mt-1 text-sm text-[#475467]">
            Cadastre categorias, produtos, acompanhamentos e praças de preparo em tempo real.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="rounded-xl border border-[#E4E7EC] bg-white px-3.5 py-2 text-xs font-bold text-[#0B1320] tabular-nums shadow-sm">
            {availableCount}/{allProducts.length} produtos disponíveis
          </span>
          {canManage && (
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="rounded-xl bg-[#C5A059] px-4 py-2 text-sm font-extrabold text-[#0B1320] shadow-sm transition hover:bg-[#B08D47]"
            >
              Importar Excel / CSV
            </button>
          )}
        </div>
      </div>

      {/* Navegação por abas */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-[#E4E7EC] bg-white p-2 shadow-sm">
        {[
          {
            key: 'CATALOG' as const,
            label: 'Categorias & Produtos',
            badge: `${allCategories.length} cat · ${allProducts.length} itens`,
          },
          {
            key: 'MODIFIERS' as const,
            label: 'Acompanhamentos & Adicionais',
            badge: 'Opções e extras',
          },
          {
            key: 'STATIONS' as const,
            label: 'Praças da Cozinha',
            badge: `${allStations.length} praças`,
          },
        ].map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                active
                  ? 'bg-[#0B1320] text-[#C5A059] shadow-sm'
                  : 'text-[#475467] hover:bg-[#F6F7F9] hover:text-[#0B1320]'
              }`}
            >
              <span>{item.label}</span>
              <span
                className={`rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                  active ? 'bg-white/10 text-white' : 'bg-[#F6F7F9] text-[#475467]'
                }`}
              >
                {item.badge}
              </span>
            </button>
          );
        })}
      </div>

      {tab === 'CATALOG' && (
        <CatalogTab
          categories={allCategories}
          products={allProducts}
          stations={allStations}
          canManage={canManage}
          selectedCategoryId={selectedCategoryId}
          onSelectCategory={setSelectedCategoryId}
          search={search}
          onSearchChange={setSearch}
        />
      )}

      {tab === 'MODIFIERS' && (
        <ModifiersTab products={allProducts} canManage={canManage} />
      )}

      {tab === 'STATIONS' && (
        <StationsTab stations={allStations} canManage={canManage} />
      )}

      {canManage && (
        <MenuImportModal open={importOpen} onClose={() => setImportOpen(false)} />
      )}
    </div>
  );
}

function CatalogTab({
  categories,
  products,
  stations,
  canManage,
  selectedCategoryId,
  onSelectCategory,
  search,
  onSearchChange,
}: {
  categories: CategoryDTO[];
  products: ProductWithStation[];
  stations: StationDTO[];
  canManage: boolean;
  selectedCategoryId: string;
  onSelectCategory: (id: string) => void;
  search: string;
  onSearchChange: (q: string) => void;
}) {
  const normalizedSearch = search.trim().toLowerCase();

  const visibleCategories = useMemo(() => {
    return categories.filter((c) => {
      if (selectedCategoryId !== 'ALL' && c.id !== selectedCategoryId) return false;
      if (!normalizedSearch) return true;
      const catMatches = c.name.toLowerCase().includes(normalizedSearch);
      const hasMatchingProduct = products.some(
        (p) =>
          p.categoryId === c.id &&
          (p.name.toLowerCase().includes(normalizedSearch) ||
            (p.description ?? '').toLowerCase().includes(normalizedSearch)),
      );
      return catMatches || hasMatchingProduct;
    });
  }, [categories, products, selectedCategoryId, normalizedSearch]);

  return (
    <div className="space-y-5">
      {canManage && <NewCategoryForm nextPosition={categories.length} />}

      {/* Filtro de categoria + busca */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E4E7EC] bg-white p-4 shadow-sm">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onSelectCategory('ALL')}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              selectedCategoryId === 'ALL'
                ? 'bg-[#0B1320] text-[#C5A059]'
                : 'border border-[#D0D5DD] bg-white text-[#475467] hover:border-[#C5A059]'
            }`}
          >
            Todas ({products.length})
          </button>
          {categories.map((cat) => {
            const count = products.filter((p) => p.categoryId === cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  selectedCategoryId === cat.id
                    ? 'bg-[#0B1320] text-[#C5A059]'
                    : 'border border-[#D0D5DD] bg-white text-[#475467] hover:border-[#C5A059]'
                }`}
              >
                {cat.name} <span className="opacity-75 tabular-nums">({count})</span>
              </button>
            );
          })}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Buscar produto ou categoria..."
          className="w-full rounded-xl border border-[#D0D5DD] bg-[#F6F7F9] px-3.5 py-2 text-sm text-[#0B1320] outline-none focus:border-[#C5A059] focus:bg-white sm:w-64"
        />
      </div>

      {visibleCategories.length === 0 && (
        <div className="rounded-2xl border border-[#E4E7EC] bg-white p-10 text-center text-sm text-[#475467]">
          Nenhuma categoria ou produto encontrado com os filtros atuais.
        </div>
      )}

      {visibleCategories.map((c) => {
        const catProducts = products.filter((p) => {
          if (p.categoryId !== c.id) return false;
          if (!normalizedSearch) return true;
          return (
            p.name.toLowerCase().includes(normalizedSearch) ||
            (p.description ?? '').toLowerCase().includes(normalizedSearch) ||
            c.name.toLowerCase().includes(normalizedSearch)
          );
        });

        return (
          <CategorySection
            key={c.id}
            category={c}
            categories={categories}
            products={catProducts}
            stations={stations}
            canManage={canManage}
          />
        );
      })}
    </div>
  );
}

function NewCategoryForm({ nextPosition }: { nextPosition: number }) {
  const create = useCreateCategory();
  const [name, setName] = useState('');

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    await create.mutateAsync({ name: clean, position: nextPosition });
    setName('');
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-wrap items-end gap-3 rounded-2xl border border-[#E4E7EC] bg-white p-4 shadow-sm"
    >
      <div className="min-w-[220px] flex-1">
        <label className="block text-xs font-bold uppercase tracking-wider text-[#0B1320]">
          Nova Categoria
        </label>
        <input
          className="mt-1.5 w-full rounded-xl border border-[#D0D5DD] px-3.5 py-2.5 text-sm text-[#0B1320] outline-none focus:border-[#C5A059]"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ex.: Hambúrgueres, Bebidas, Sobremesas..."
          required
          maxLength={80}
        />
      </div>
      <button
        type="submit"
        disabled={create.isPending}
        className="rounded-xl bg-[#0B1320] px-5 py-2.5 text-sm font-bold text-[#C5A059] transition hover:bg-[#18263D] disabled:opacity-50"
      >
        {create.isPending ? 'Salvando...' : '+ Criar Categoria'}
      </button>
      {create.error && (
        <p className="w-full text-xs font-semibold text-red-700">{errorMessage(create.error)}</p>
      )}
    </form>
  );
}

function CategorySection({
  category,
  categories,
  products,
  stations,
  canManage,
}: {
  category: CategoryDTO;
  categories: CategoryDTO[];
  products: ProductWithStation[];
  stations: StationDTO[];
  canManage: boolean;
}) {
  const update = useUpdateCategory();
  const remove = useDeleteCategory();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const error = update.error ?? remove.error;

  return (
    <section className="overflow-hidden rounded-2xl border border-[#E4E7EC] bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E7EC] bg-[#F6F7F9] px-5 py-3.5">
        {editing ? (
          <div className="flex flex-wrap items-center gap-2">
            <input
              className="rounded-xl border border-[#D0D5DD] bg-white px-3 py-1.5 text-sm font-semibold text-[#0B1320] outline-none focus:border-[#C5A059]"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button
              type="button"
              disabled={update.isPending}
              onClick={async () => {
                if (!name.trim()) return;
                await update.mutateAsync({ id: category.id, name: name.trim() });
                setEditing(false);
              }}
              className="rounded-lg bg-[#0B1320] px-3.5 py-1.5 text-xs font-bold text-[#C5A059]"
            >
              Salvar
            </button>
            <button
              type="button"
              onClick={() => {
                setName(category.name);
                setEditing(false);
              }}
              className="rounded-lg border border-[#D0D5DD] bg-white px-3 py-1.5 text-xs font-semibold text-[#475467]"
            >
              Cancelar
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-extrabold text-[#0B1320]">{category.name}</h2>
            <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-[#475467] ring-1 ring-[#E4E7EC] tabular-nums">
              {products.length} {products.length === 1 ? 'item' : 'itens'}
            </span>
            {!category.isActive && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                Categoria inativa
              </span>
            )}
          </div>
        )}

        {canManage && !editing && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="rounded-lg border border-[#D0D5DD] bg-white px-3 py-1.5 text-xs font-bold text-[#0B1320] hover:border-[#C5A059]"
            >
              Renomear
            </button>
            <button
              type="button"
              disabled={update.isPending}
              onClick={() =>
                update.mutate({ id: category.id, isActive: !category.isActive })
              }
              className="rounded-lg border border-[#D0D5DD] bg-white px-3 py-1.5 text-xs font-bold text-[#475467] hover:border-[#C5A059] hover:text-[#0B1320]"
            >
              {category.isActive ? 'Desativar' : 'Ativar'}
            </button>
            <button
              type="button"
              disabled={remove.isPending}
              onClick={() => {
                if (confirm(`Excluir a categoria "${category.name}"?`)) {
                  remove.mutate(category.id);
                }
              }}
              className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50"
            >
              Excluir
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="border-b border-red-200 bg-red-50 px-5 py-2.5 text-xs font-semibold text-red-700">
          {errorMessage(error)}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-[#E4E7EC] text-left text-xs">
          <thead className="bg-white font-bold uppercase tracking-wider text-[#475467]">
            <tr>
              <th className="px-4 py-3">Produto</th>
              <th className="px-4 py-3">Descrição / Acompanhamentos</th>
              <th className="px-4 py-3">Praça (KDS)</th>
              <th className="px-4 py-3">Preço</th>
              <th className="px-4 py-3">Disponibilidade</th>
              {canManage && <th className="px-4 py-3 text-right">Ações</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E7EC]">
            {products.map((p) => (
              <ProductRow
                key={p.id}
                product={p}
                categories={categories}
                stations={stations}
                canManage={canManage}
              />
            ))}
            {products.length === 0 && (
              <tr>
                <td colSpan={canManage ? 6 : 5} className="px-4 py-6 text-center text-[#475467]">
                  Nenhum produto cadastrado nesta categoria ainda.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {canManage && (
        <NewProductForm
          categoryId={category.id}
          stations={stations}
          nextPosition={products.length}
        />
      )}
    </section>
  );
}

function ProductRow({
  product,
  categories,
  stations,
  canManage,
}: {
  product: ProductWithStation;
  categories: CategoryDTO[];
  stations: StationDTO[];
  canManage: boolean;
}) {
  const update = useUpdateProduct();
  const toggleAvailability = useToggleProductAvailability();
  const remove = useDeleteProduct();

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(product.name);
  const [description, setDescription] = useState(product.description ?? '');
  const [price, setPrice] = useState((product.priceCents / 100).toFixed(2).replace('.', ','));
  const [categoryId, setCategoryId] = useState(product.categoryId);
  const [stationId, setStationId] = useState<string>(product.stationId ?? '');
  const [localError, setLocalError] = useState<string | null>(null);

  const stationName = stations.find((s) => s.id === product.stationId)?.name ?? null;

  const error =
    localError ??
    (update.error
      ? errorMessage(update.error)
      : toggleAvailability.error
        ? errorMessage(toggleAvailability.error)
        : remove.error
          ? errorMessage(remove.error)
          : null);

  async function save() {
    const priceCents = toCents(price);
    if (priceCents === null) return setLocalError('Preço inválido (ex.: 19,90)');
    if (!name.trim()) return setLocalError('Informe o nome do produto');
    setLocalError(null);

    const payload: UpdateProductWithStation = {
      id: product.id,
      name: name.trim(),
      description: description.trim() || null,
      priceCents,
      categoryId,
      stationId: stationId || null,
    };

    await update.mutateAsync(payload);
    setEditing(false);
  }

  if (editing) {
    return (
      <tr className="bg-amber-50/30 align-top">
        <td className="space-y-1.5 p-3">
          <input
            className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1320]"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <select
            className="w-full rounded-lg border border-[#D0D5DD] bg-white px-2.5 py-1.5 text-xs text-[#0B1320]"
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
        <td className="p-3">
          <input
            className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-1.5 text-xs text-[#0B1320]"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Descrição ou acompanhamentos inclusos"
          />
        </td>
        <td className="p-3">
          <select
            className="w-full rounded-lg border border-[#D0D5DD] bg-white px-2.5 py-1.5 text-xs text-[#0B1320]"
            value={stationId}
            onChange={(e) => setStationId(e.target.value)}
          >
            <option value="">Todas / Geral</option>
            {stations.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </select>
        </td>
        <td className="p-3">
          <input
            className="w-28 rounded-lg border border-[#D0D5DD] bg-white px-3 py-1.5 text-xs font-bold text-[#0B1320] tabular-nums"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </td>
        <td className="p-3" />
        <td className="space-x-2 p-3 text-right whitespace-nowrap">
          <button
            type="button"
            onClick={save}
            disabled={update.isPending}
            className="rounded-lg bg-[#0B1320] px-3 py-1.5 text-xs font-bold text-[#C5A059] disabled:opacity-50"
          >
            Salvar
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="rounded-lg border border-[#D0D5DD] bg-white px-3 py-1.5 text-xs font-semibold text-[#475467]"
          >
            Cancelar
          </button>
          {error && <p className="mt-1 text-xs font-semibold text-red-700">{error}</p>}
        </td>
      </tr>
    );
  }

  return (
    <tr className="hover:bg-slate-50/80">
      <td className="p-3.5 font-bold text-[#0B1320]">{product.name}</td>
      <td className="p-3.5 text-[#475467]">{product.description ?? '—'}</td>
      <td className="p-3.5">
        {stationName ? (
          <span className="inline-block rounded-md bg-[#0B1320] px-2 py-0.5 text-[11px] font-bold text-[#C5A059]">
            {stationName}
          </span>
        ) : (
          <span className="text-xs text-[#475467]">Geral</span>
        )}
      </td>
      <td className="p-3.5 font-extrabold text-[#0B1320] tabular-nums">
        {formatCents(product.priceCents)}
      </td>
      <td className="p-3.5">
        <button
          type="button"
          disabled={!canManage || toggleAvailability.isPending}
          onClick={() =>
            toggleAvailability.mutate({
              id: product.id,
              isAvailable: !product.isAvailable,
            })
          }
          className={`rounded-full px-3 py-1 text-[11px] font-bold transition disabled:cursor-not-allowed ${
            product.isAvailable
              ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
              : 'bg-red-100 text-red-800 hover:bg-red-200'
          }`}
        >
          {product.isAvailable ? 'Disponível' : 'Esgotado'}
        </button>
      </td>
      {canManage && (
        <td className="space-x-2 p-3.5 text-right whitespace-nowrap">
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="rounded-lg border border-[#D0D5DD] bg-white px-3 py-1.5 text-xs font-bold text-[#0B1320] hover:border-[#C5A059]"
          >
            Editar
          </button>
          <button
            type="button"
            disabled={remove.isPending}
            onClick={() => {
              if (confirm(`Excluir "${product.name}"?`)) {
                remove.mutate(product.id);
              }
            }}
            className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50"
          >
            Excluir
          </button>
          {error && <p className="mt-1 text-xs font-semibold text-red-700">{error}</p>}
        </td>
      )}
    </tr>
  );
}

function NewProductForm({
  categoryId,
  stations,
  nextPosition,
}: {
  categoryId: string;
  stations: StationDTO[];
  nextPosition: number;
}) {
  const create = useCreateProduct();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [stationId, setStationId] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const priceCents = toCents(price);
    if (priceCents === null) return setLocalError('Preço inválido (ex.: 14,90)');
    setLocalError(null);

    const payload: CreateProductWithStation = {
      categoryId,
      name: name.trim(),
      description: description.trim() || null,
      priceCents,
      position: nextPosition,
      stationId: stationId || null,
    };

    await create.mutateAsync(payload);
    setName('');
    setDescription('');
    setPrice('');
    setStationId('');
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-wrap items-end gap-3 border-t border-[#E4E7EC] bg-[#F6F7F9]/60 p-4"
    >
      <div className="min-w-[180px] flex-1">
        <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475467]">
          Novo Produto
        </label>
        <input
          className="mt-1 w-full rounded-xl border border-[#D0D5DD] bg-white px-3 py-2 text-sm text-[#0B1320] outline-none focus:border-[#C5A059]"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ex.: X-Bacon Artesanal"
          required
          maxLength={120}
        />
      </div>
      <div className="min-w-[200px] flex-1">
        <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475467]">
          Descrição / Acompanhamentos
        </label>
        <input
          className="mt-1 w-full rounded-xl border border-[#D0D5DD] bg-white px-3 py-2 text-sm text-[#0B1320] outline-none focus:border-[#C5A059]"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Ex.: Acompanha batata frita"
          maxLength={500}
        />
      </div>
      <div className="min-w-[150px]">
        <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475467]">
          Praça (KDS)
        </label>
        <select
          className="mt-1 w-full rounded-xl border border-[#D0D5DD] bg-white px-3 py-2 text-sm text-[#0B1320] outline-none focus:border-[#C5A059]"
          value={stationId}
          onChange={(e) => setStationId(e.target.value)}
        >
          <option value="">Todas / Geral</option>
          {stations.map((st) => (
            <option key={st.id} value={st.id}>
              {st.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475467]">
          Preço (R$)
        </label>
        <input
          className="mt-1 w-28 rounded-xl border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-bold text-[#0B1320] tabular-nums outline-none focus:border-[#C5A059]"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="0,00"
          required
          inputMode="decimal"
        />
      </div>
      <button
        type="submit"
        disabled={create.isPending}
        className="rounded-xl bg-[#C5A059] px-4 py-2 text-sm font-extrabold text-[#0B1320] transition hover:bg-[#B08D47] disabled:opacity-50"
      >
        {create.isPending ? 'Adicionando...' : '+ Adicionar Item'}
      </button>
      {(localError ?? create.error) && (
        <p className="w-full text-xs font-semibold text-red-700">
          {localError ?? errorMessage(create.error)}
        </p>
      )}
    </form>
  );
}

function ModifiersTab({
  products,
  canManage,
}: {
  products: ProductWithStation[];
  canManage: boolean;
}) {
  const groupsQuery = useModifierGroups();
  const saveGroup = useSaveModifierGroup();
  const deleteGroup = useDeleteModifierGroup();

  const [groupName, setGroupName] = useState('');
  const [minSelect, setMinSelect] = useState('0');
  const [maxSelect, setMaxSelect] = useState('1');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [options, setOptions] = useState<DraftModifier[]>([
    { name: '', priceInput: '0,00', isAvailable: true },
  ]);
  const [formError, setFormError] = useState<string | null>(null);

  function addOptionRow() {
    setOptions((prev) => [...prev, { name: '', priceInput: '0,00', isAvailable: true }]);
  }

  function updateOption(index: number, patch: Partial<DraftModifier>) {
    setOptions((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  function toggleProductLink(productId: string) {
    setSelectedProductIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId],
    );
  }

  async function handleCreateGroup(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!groupName.trim()) {
      setFormError('Informe o nome do grupo de acompanhamentos.');
      return;
    }

    const parsedModifiers = options
      .filter((o) => o.name.trim().length > 0)
      .map((o, idx) => {
        const cents = toCents(o.priceInput);
        if (cents === null) return null;
        return {
          name: o.name.trim(),
          priceCents: cents,
          isAvailable: o.isAvailable,
          position: idx,
        };
      });

    if (parsedModifiers.some((m) => m === null)) {
      setFormError('Verifique o valor (R$) de cada acompanhamento.');
      return;
    }

    const cleanModifiers = parsedModifiers.filter(
      (m): m is NonNullable<typeof m> => m !== null,
    );

    try {
      await saveGroup.mutateAsync({
        name: groupName.trim(),
        minSelect: Math.max(0, Number(minSelect) || 0),
        maxSelect: Math.max(1, Number(maxSelect) || 1),
        isActive: true,
        productIds: selectedProductIds,
        modifiers: cleanModifiers,
      });
      setGroupName('');
      setMinSelect('0');
      setMaxSelect('1');
      setSelectedProductIds([]);
      setOptions([{ name: '', priceInput: '0,00', isAvailable: true }]);
    } catch (err) {
      setFormError(errorMessage(err));
    }
  }

  const groups = Array.isArray(groupsQuery.data) ? groupsQuery.data : [];

  return (
    <div className="space-y-6">
      {canManage && (
        <form
          onSubmit={handleCreateGroup}
          className="space-y-4 rounded-2xl border border-[#E4E7EC] bg-white p-5 shadow-sm"
        >
          <div className="border-b border-[#E4E7EC] pb-3">
            <h2 className="text-base font-extrabold text-[#0B1320]">
              Novo Grupo de Acompanhamentos / Adicionais
            </h2>
            <p className="mt-0.5 text-xs text-[#475467]">
              Crie opções extras (ex.: molhos, acompanhamentos, adicionais) e vincule aos produtos.
            </p>
          </div>

          {formError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              {formError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <label className="block text-xs font-bold text-[#0B1320]">Nome do Grupo</label>
              <input
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Ex.: Acompanhamentos do Prato"
                className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3.5 py-2 text-sm outline-none focus:border-[#C5A059]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0B1320]">Mínimo de escolhas</label>
              <input
                type="number"
                min={0}
                max={20}
                value={minSelect}
                onChange={(e) => setMinSelect(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3.5 py-2 text-sm outline-none focus:border-[#C5A059]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0B1320]">Máximo de escolhas</label>
              <input
                type="number"
                min={1}
                max={30}
                value={maxSelect}
                onChange={(e) => setMaxSelect(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#D0D5DD] px-3.5 py-2 text-sm outline-none focus:border-[#C5A059]"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#475467]">
                Opções / Acompanhamentos
              </span>
              <button
                type="button"
                onClick={addOptionRow}
                className="rounded-lg border border-[#D0D5DD] bg-[#F6F7F9] px-3 py-1 text-xs font-bold text-[#0B1320] hover:border-[#C5A059]"
              >
                + Adicionar opção
              </button>
            </div>

            {options.map((opt, idx) => (
              <div key={idx} className="flex flex-wrap items-center gap-2">
                <input
                  value={opt.name}
                  onChange={(e) => updateOption(idx, { name: e.target.value })}
                  placeholder="Ex.: Batata rústica ou Bacon extra"
                  className="min-w-[200px] flex-1 rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
                />
                <input
                  value={opt.priceInput}
                  onChange={(e) => updateOption(idx, { priceInput: e.target.value })}
                  placeholder="0,00"
                  className="w-28 rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-[#C5A059]"
                />
                {options.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}
                    className="rounded-lg border border-red-200 px-2.5 py-2 text-xs font-bold text-red-700 hover:bg-red-50"
                  >
                    Remover
                  </button>
                )}
              </div>
            ))}
          </div>

          {products.length > 0 && (
            <div className="space-y-2">
              <span className="block text-xs font-bold uppercase tracking-wider text-[#475467]">
                Vincular aos Produtos
              </span>
              <div className="flex flex-wrap gap-2">
                {products.map((prod) => {
                  const checked = selectedProductIds.includes(prod.id);
                  return (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => toggleProductLink(prod.id)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                        checked
                          ? 'border-[#0B1320] bg-[#0B1320] text-[#C5A059]'
                          : 'border-[#D0D5DD] bg-white text-[#475467] hover:border-[#C5A059]'
                      }`}
                    >
                      {checked ? '✓ ' : ''}
                      {prod.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={saveGroup.isPending}
            className="rounded-xl bg-[#C5A059] px-5 py-2.5 text-sm font-extrabold text-[#0B1320] transition hover:bg-[#B08D47] disabled:opacity-50"
          >
            {saveGroup.isPending ? 'Salvando grupo...' : 'Salvar Grupo de Acompanhamentos'}
          </button>
        </form>
      )}

      {groupsQuery.isError ? (
        <div className="rounded-2xl border border-[#E4E7EC] bg-white p-6 text-xs text-[#475467]">
          A listagem de grupos de acompanhamentos depende do endpoint{' '}
          <code className="font-mono">/modifier-groups</code> na API. Se ainda não estiver criado no
          backend, posso gerar a rota completa de <code className="font-mono">modifier-groups</code>{' '}
          no próximo passo.
        </div>
      ) : groups.length === 0 ? (
        <div className="rounded-2xl border border-[#E4E7EC] bg-white p-8 text-center text-sm text-[#475467]">
          Nenhum grupo de acompanhamentos cadastrado ainda.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {groups.map((grp, i) => (
            <div
              key={grp.id ?? i}
              className="space-y-2 rounded-2xl border border-[#E4E7EC] bg-white p-4 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-[#0B1320]">{grp.name}</h3>
                {canManage && grp.id && (
                  <button
                    type="button"
                    onClick={() => deleteGroup.mutate(grp.id!)}
                    className="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-bold text-red-700 hover:bg-red-50"
                  >
                    Excluir
                  </button>
                )}
              </div>
              <ul className="divide-y divide-slate-100 text-xs">
                {(grp.modifiers ?? []).map((m, idx) => (
                  <li key={m.id ?? idx} className="flex justify-between py-1.5">
                    <span className="font-medium text-[#0B1320]">{m.name}</span>
                    <span className="font-bold text-[#475467] tabular-nums">
                      {m.priceCents > 0 ? `+ ${formatCents(m.priceCents)}` : 'Incluso'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function StationsTab({
  stations,
  canManage,
}: {
  stations: StationDTO[];
  canManage: boolean;
}) {
  const createStation = useCreateStation();
  const [name, setName] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await createStation.mutateAsync({ name: name.trim(), position: stations.length });
    setName('');
  }

  return (
    <div className="space-y-5">
      {canManage && (
        <form
          onSubmit={handleSubmit}
          className="flex flex-wrap items-end gap-3 rounded-2xl border border-[#E4E7EC] bg-white p-4 shadow-sm"
        >
          <div className="min-w-[220px] flex-1">
            <label className="block text-xs font-bold uppercase tracking-wider text-[#0B1320]">
              Nova Praça da Cozinha
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Chapa, Forno, Bar / Bebidas"
              required
              maxLength={80}
              className="mt-1.5 w-full rounded-xl border border-[#D0D5DD] px-3.5 py-2.5 text-sm outline-none focus:border-[#C5A059]"
            />
          </div>
          <button
            type="submit"
            disabled={createStation.isPending}
            className="rounded-xl bg-[#0B1320] px-5 py-2.5 text-sm font-bold text-[#C5A059] hover:bg-[#18263D] disabled:opacity-50"
          >
            {createStation.isPending ? 'Salvando...' : '+ Criar Praça'}
          </button>
        </form>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {stations.map((st) => (
          <div
            key={st.id}
            className="flex items-center justify-between rounded-2xl border border-[#E4E7EC] bg-white p-4 shadow-sm"
          >
            <div>
              <p className="text-sm font-extrabold text-[#0B1320]">{st.name}</p>
              <p className="text-xs text-[#475467]">
                {st.isActive ? 'Ativa para roteamento KDS' : 'Inativa'}
              </p>
            </div>
            <span className="rounded-full bg-[#F6F7F9] px-3 py-1 text-xs font-bold text-[#0B1320]">
              Praça
            </span>
          </div>
        ))}
        {stations.length === 0 && (
          <div className="col-span-full rounded-2xl border border-[#E4E7EC] bg-white p-8 text-center text-sm text-[#475467]">
            Nenhuma praça cadastrada ainda.
          </div>
        )}
      </div>
    </div>
  );
}