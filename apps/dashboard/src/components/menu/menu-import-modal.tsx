'use client';

import type {
  MenuImportCommitResponseDTO,
  MenuImportPreviewDTO,
  MenuImportPreviewRowDTO,
} from '@trono/shared';
import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { errorMessage } from '@/lib/api';
import { getApiUrl } from '@/lib/env';
import { useMenuImportCommit, useMenuImportPreview } from '@/lib/queries';
import { useTenant } from '@/lib/tenant-context';

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

function formatMoneyBRL(cents: number | null): string {
  if (cents === null) return '—';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Não foi possível ler o arquivo selecionado.'));
        return;
      }
      const base64 = reader.result.includes(',') ? (reader.result.split(',').pop() ?? '') : reader.result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Erro ao ler o arquivo no navegador.'));
    reader.readAsDataURL(file);
  });
}

interface MenuImportModalProps {
  open: boolean;
  onClose: () => void;
}

export function MenuImportModal({ open, onClose }: MenuImportModalProps) {
  const { tenant } = useTenant();
  const previewMutation = useMenuImportPreview();
  const commitMutation = useMenuImportCommit();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [step, setStep] = useState<'upload' | 'preview' | 'done'>('upload');
  const [dragging, setDragging] = useState(false);
  const [downloadingFormat, setDownloadingFormat] = useState<'xlsx' | 'csv' | null>(null);
  const [preview, setPreview] = useState<MenuImportPreviewDTO | null>(null);
  const [rowFilter, setRowFilter] = useState<'ALL' | 'VALID' | 'ERROR'>('ALL');
  const [createMissing, setCreateMissing] = useState(true);
  const [commitResult, setCommitResult] = useState<MenuImportCommitResponseDTO | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  function resetState() {
    setStep('upload');
    setPreview(null);
    setCommitResult(null);
    setRowFilter('ALL');
    setCreateMissing(true);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleClose() {
    resetState();
    onClose();
  }

  async function handleDownloadTemplate(format: 'xlsx' | 'csv') {
    setError(null);
    setDownloadingFormat(format);
    try {
      const response = await fetch(`${getApiUrl()}/menu/import/template?format=${format}`, {
        method: 'GET',
        credentials: 'include',
        headers: { 'x-tenant-id': tenant.id },
      });

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        const msg =
          body && typeof body === 'object' && 'message' in body && typeof body.message === 'string'
            ? body.message
            : `Falha ao baixar planilha modelo (HTTP ${response.status})`;
        throw new Error(msg);
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `trono-modelo-cardapio.${format}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setDownloadingFormat(null);
    }
  }

  async function processFile(file: File) {
    setError(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.csv')) {
      setError('Formato inválido. Envie uma planilha .xlsx ou .csv.');
      return;
    }
    if (file.size === 0) {
      setError('O arquivo selecionado está vazio.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError('O arquivo ultrapassa o limite máximo de 5 MB.');
      return;
    }

    try {
      const fileBase64 = await readFileAsBase64(file);
      const data = await previewMutation.mutateAsync({
        fileName: file.name,
        fileBase64,
      });
      setPreview(data);
      setRowFilter(data.errorCount > 0 ? 'ERROR' : 'ALL');
      setStep('preview');
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) void processFile(file);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void processFile(file);
  }

  async function handleCommit() {
    if (!preview) return;
    setError(null);

    const validRows = preview.rows.filter(
      (r): r is MenuImportPreviewRowDTO & { priceCents: number } =>
        r.action !== 'ERROR' && r.priceCents !== null,
    );

    if (validRows.length === 0) {
      setError('Não há linhas válidas para importar.');
      return;
    }

    try {
      const result = await commitMutation.mutateAsync({
        createMissingCategoriesAndStations: createMissing,
        skippedErrors: preview.errorCount,
        rows: validRows.map((r) => ({
          categoryName: r.categoryName,
          productName: r.productName,
          description: r.description,
          priceCents: r.priceCents,
          stationName: r.stationName,
          isAvailable: r.isAvailable,
        })),
      });
      setCommitResult(result);
      setStep('done');
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const filteredRows = (preview?.rows ?? []).filter((row) => {
    if (rowFilter === 'VALID') return row.action !== 'ERROR';
    if (rowFilter === 'ERROR') return row.action === 'ERROR';
    return true;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#E4E7EC] bg-white shadow-2xl">
        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-4 border-b border-[#E4E7EC] bg-[#0B1320] px-6 py-4 text-white">
          <div>
            <span className="inline-block rounded bg-[#C5A059]/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-[#C5A059]">
              Importação em Massa · Excel / CSV
            </span>
            <h2 className="mt-1.5 text-lg font-extrabold">Importar Cardápio por Planilha</h2>
            <p className="text-xs text-slate-300">
              Etapa{' '}
              {step === 'upload'
                ? '1 de 3 — Enviar planilha'
                : step === 'preview'
                  ? '2 de 3 — Conferir pré-visualização (Dry-Run)'
                  : '3 de 3 — Importação concluída'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg border border-[#23334D] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-[#C5A059] hover:text-[#C5A059]"
          >
            Fechar
          </button>
        </div>

        {/* Conteúdo */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {/* ETAPA 1: UPLOAD */}
          {step === 'upload' && (
            <div className="space-y-5">
              <div className="rounded-xl border border-[#E4E7EC] bg-[#F6F7F9] p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-[#0B1320]">
                  1. Baixe a planilha modelo oficial
                </p>
                <p className="mt-1 text-xs text-[#475467]">
                  Colunas aceitas:{' '}
                  <code className="font-mono text-[#0B1320]">
                    categoria, nome_produto, descricao, preco_reais, praca_cozinha, disponivel
                  </code>
                  . Limite de até 500 linhas e 5 MB por envio.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={downloadingFormat !== null}
                    onClick={() => handleDownloadTemplate('xlsx')}
                    className="rounded-lg bg-[#0B1320] px-4 py-2 text-xs font-bold text-white hover:bg-[#18263D] disabled:opacity-60"
                  >
                    {downloadingFormat === 'xlsx' ? 'Baixando...' : 'Baixar Modelo Excel (.xlsx)'}
                  </button>
                  <button
                    type="button"
                    disabled={downloadingFormat !== null}
                    onClick={() => handleDownloadTemplate('csv')}
                    className="rounded-lg border border-[#D0D5DD] bg-white px-4 py-2 text-xs font-semibold text-[#0B1320] hover:border-[#C5A059] disabled:opacity-60"
                  >
                    {downloadingFormat === 'csv' ? 'Baixando...' : 'Baixar Modelo CSV (.csv)'}
                  </button>
                </div>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDrop}
                className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-10 text-center transition ${
                  dragging
                    ? 'border-[#C5A059] bg-amber-50/50'
                    : 'border-[#D0D5DD] bg-white hover:border-[#C5A059]'
                }`}
              >
                <p className="text-sm font-bold text-[#0B1320]">
                  {previewMutation.isPending
                    ? 'Validando linhas da planilha...'
                    : 'Arraste seu arquivo .xlsx ou .csv aqui'}
                </p>
                <p className="mt-1 text-xs text-[#475467]">
                  Nenhuma alteração será gravada ainda — primeiro você revisa a pré-visualização completa.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.csv"
                  onChange={handleFileChange}
                  disabled={previewMutation.isPending}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={previewMutation.isPending}
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-4 rounded-lg bg-[#C5A059] px-5 py-2.5 text-sm font-bold text-[#0B1320] transition hover:bg-[#B08D47] disabled:opacity-60"
                >
                  {previewMutation.isPending ? 'Processando...' : 'Selecionar arquivo no computador'}
                </button>
              </div>
            </div>
          )}

          {/* ETAPA 2: PREVIEW (DRY-RUN) */}
          {step === 'preview' && preview && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-[#E4E7EC] bg-[#F6F7F9] p-3.5">
                  <p className="text-[11px] font-bold uppercase text-[#475467]">Total de Linhas</p>
                  <p className="mt-1 text-2xl font-extrabold text-[#0B1320] tabular-nums">
                    {preview.totalRows}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
                  <p className="text-[11px] font-bold uppercase text-emerald-800">Novos Produtos</p>
                  <p className="mt-1 text-2xl font-extrabold text-emerald-900 tabular-nums">
                    {preview.createCount}
                  </p>
                </div>
                <div className="rounded-xl border border-sky-200 bg-sky-50 p-3.5">
                  <p className="text-[11px] font-bold uppercase text-sky-800">Atualizações</p>
                  <p className="mt-1 text-2xl font-extrabold text-sky-900 tabular-nums">
                    {preview.updateCount}
                  </p>
                </div>
                <div
                  className={`rounded-xl border p-3.5 ${
                    preview.errorCount > 0
                      ? 'border-red-200 bg-red-50'
                      : 'border-[#E4E7EC] bg-[#F6F7F9]'
                  }`}
                >
                  <p
                    className={`text-[11px] font-bold uppercase ${
                      preview.errorCount > 0 ? 'text-red-800' : 'text-[#475467]'
                    }`}
                  >
                    Linhas com Erro
                  </p>
                  <p
                    className={`mt-1 text-2xl font-extrabold tabular-nums ${
                      preview.errorCount > 0 ? 'text-red-700' : 'text-[#0B1320]'
                    }`}
                  >
                    {preview.errorCount}
                  </p>
                </div>
              </div>

              {(preview.missingCategories.length > 0 || preview.missingStations.length > 0) && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
                  <p className="font-bold">Novas estruturas detectadas na planilha:</p>
                  {preview.missingCategories.length > 0 && (
                    <p className="mt-1">
                      <strong>Categorias a criar ({preview.missingCategories.length}):</strong>{' '}
                      {preview.missingCategories.join(', ')}
                    </p>
                  )}
                  {preview.missingStations.length > 0 && (
                    <p className="mt-1">
                      <strong>Praças da cozinha a criar ({preview.missingStations.length}):</strong>{' '}
                      {preview.missingStations.join(', ')}
                    </p>
                  )}
                  <label className="mt-3 flex items-center gap-2 font-semibold text-[#0B1320]">
                    <input
                      type="checkbox"
                      checked={createMissing}
                      onChange={(e) => setCreateMissing(e.target.checked)}
                      className="h-4 w-4 rounded"
                    />
                    Criar automaticamente as categorias e praças faltantes durante a importação
                  </label>
                </div>
              )}

              {/* Filtros da tabela de preview */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[#475467]">
                  Arquivo: <strong className="font-mono text-[#0B1320]">{preview.fileName}</strong>
                </p>
                <div className="flex gap-1.5">
                  {[
                    { key: 'ALL', label: `Todas (${preview.totalRows})` },
                    { key: 'VALID', label: `Válidas (${preview.validRows})` },
                    { key: 'ERROR', label: `Com Erro (${preview.errorCount})` },
                  ].map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setRowFilter(t.key as 'ALL' | 'VALID' | 'ERROR')}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                        rowFilter === t.key
                          ? 'bg-[#0B1320] text-[#C5A059]'
                          : 'border border-[#D0D5DD] bg-white text-[#475467]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[#E4E7EC]">
                <table className="min-w-full divide-y divide-[#E4E7EC] text-left text-xs">
                  <thead className="bg-[#F6F7F9] font-bold uppercase tracking-wider text-[#475467]">
                    <tr>
                      <th className="px-3 py-2.5">Linha</th>
                      <th className="px-3 py-2.5">Ação</th>
                      <th className="px-3 py-2.5">Categoria</th>
                      <th className="px-3 py-2.5">Produto</th>
                      <th className="px-3 py-2.5">Preço</th>
                      <th className="px-3 py-2.5">Praça</th>
                      <th className="px-3 py-2.5">Status / Erros</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E7EC]">
                    {filteredRows.map((row) => (
                      <tr
                        key={`row-${row.rowNumber}`}
                        className={row.action === 'ERROR' ? 'bg-red-50/70' : 'bg-white'}
                      >
                        <td className="px-3 py-2.5 font-mono font-bold text-[#475467] tabular-nums">
                          #{row.rowNumber}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              row.action === 'CREATE'
                                ? 'bg-emerald-100 text-emerald-800'
                                : row.action === 'UPDATE'
                                  ? 'bg-sky-100 text-sky-900'
                                  : 'bg-red-100 text-red-800'
                            }`}
                          >
                            {row.action === 'CREATE'
                              ? 'NOVO'
                              : row.action === 'UPDATE'
                                ? 'ATUALIZAR'
                                : 'ERRO'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-medium text-[#0B1320]">
                          {row.categoryName || '—'}
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="font-bold text-[#0B1320]">{row.productName || '—'}</p>
                          {row.description && (
                            <p className="max-w-xs truncate text-[11px] text-[#475467]">
                              {row.description}
                            </p>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-semibold text-[#0B1320] tabular-nums">
                          {formatMoneyBRL(row.priceCents)}
                        </td>
                        <td className="px-3 py-2.5 text-[#475467]">{row.stationName ?? '—'}</td>
                        <td className="px-3 py-2.5">
                          {row.errors.length > 0 ? (
                            <ul className="list-disc pl-4 text-red-700">
                              {row.errors.map((errMsg, idx) => (
                                <li key={idx}>{errMsg}</li>
                              ))}
                            </ul>
                          ) : (
                            <span
                              className={`font-semibold ${
                                row.isAvailable ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {row.isAvailable ? 'Disponível' : 'Esgotado'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ETAPA 3: CONCLUÍDO */}
          {step === 'done' && commitResult && (
            <div className="space-y-4 py-4 text-center">
              <span className="inline-block rounded-full bg-emerald-100 px-4 py-1 text-xs font-bold text-emerald-800">
                Cardápio sincronizado em tempo real
              </span>
              <h3 className="text-xl font-extrabold text-[#0B1320]">Importação concluída com sucesso!</h3>
              <p className="mx-auto max-w-lg text-sm text-[#475467]">
                Todos os itens válidos foram gravados em transação única no PostgreSQL e propagados via
                Socket.io para os dispositivos do estabelecimento.
              </p>

              <div className="mx-auto grid max-w-2xl gap-3 pt-2 sm:grid-cols-4">
                <div className="rounded-xl border border-[#E4E7EC] bg-[#F6F7F9] p-3">
                  <p className="text-[11px] font-bold uppercase text-[#475467]">Categorias Criadas</p>
                  <p className="mt-1 text-2xl font-extrabold text-[#0B1320] tabular-nums">
                    {commitResult.createdCategories}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E4E7EC] bg-[#F6F7F9] p-3">
                  <p className="text-[11px] font-bold uppercase text-[#475467]">Praças Criadas</p>
                  <p className="mt-1 text-2xl font-extrabold text-[#0B1320] tabular-nums">
                    {commitResult.createdStations}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                  <p className="text-[11px] font-bold uppercase text-emerald-800">Produtos Criados</p>
                  <p className="mt-1 text-2xl font-extrabold text-emerald-900 tabular-nums">
                    {commitResult.createdProducts}
                  </p>
                </div>
                <div className="rounded-xl border border-sky-200 bg-sky-50 p-3">
                  <p className="text-[11px] font-bold uppercase text-sky-800">Atualizados</p>
                  <p className="mt-1 text-2xl font-extrabold text-sky-900 tabular-nums">
                    {commitResult.updatedProducts}
                  </p>
                </div>
              </div>

              {commitResult.skippedErrors > 0 && (
                <p className="text-xs text-amber-800">
                  {commitResult.skippedErrors} linha(s) com erro foram ignoradas conforme a pré-visualização.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E7EC] bg-[#F6F7F9] px-6 py-4">
          {step === 'upload' && (
            <button
              type="button"
              onClick={handleClose}
              className="ml-auto rounded-lg border border-[#D0D5DD] bg-white px-4 py-2 text-sm font-semibold text-[#475467]"
            >
              Cancelar
            </button>
          )}

          {step === 'preview' && preview && (
            <>
              <button
                type="button"
                onClick={resetState}
                className="rounded-lg border border-[#D0D5DD] bg-white px-4 py-2 text-sm font-semibold text-[#0B1320]"
              >
                ← Enviar outra planilha
              </button>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleClose}
                  className="rounded-lg border border-[#D0D5DD] bg-white px-4 py-2 text-sm font-semibold text-[#475467]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={preview.validRows === 0 || commitMutation.isPending}
                  onClick={handleCommit}
                  className="rounded-lg bg-[#C5A059] px-5 py-2 text-sm font-bold text-[#0B1320] transition hover:bg-[#B08D47] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {commitMutation.isPending
                    ? 'Importando...'
                    : `Confirmar e Importar (${preview.validRows} válida${preview.validRows === 1 ? '' : 's'})`}
                </button>
              </div>
            </>
          )}

          {step === 'done' && (
            <div className="ml-auto flex gap-2">
              <button
                type="button"
                onClick={resetState}
                className="rounded-lg border border-[#D0D5DD] bg-white px-4 py-2 text-sm font-semibold text-[#0B1320]"
              >
                Importar outra planilha
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="rounded-lg bg-[#C5A059] px-5 py-2 text-sm font-bold text-[#0B1320] hover:bg-[#B08D47]"
              >
                Concluir
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}