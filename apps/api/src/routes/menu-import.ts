import { Readable } from 'node:stream';
import { and, category, eq, product, station } from '@trono/database';
import {
  menuImportCommitSchema,
  menuImportFileSchema,
  tenantRoom,
  type MenuImportCommitResponseDTO,
  type MenuImportPreviewDTO,
  type MenuImportPreviewRowDTO,
} from '@trono/shared';
import ExcelJS from 'exceljs';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { badRequest } from '../errors.js';
import { requireTenant } from '../guards.js';
import { AuditService } from '../services/audit.js';

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_IMPORT_ROWS = 500;

const templateQuerySchema = z.object({
  format: z.enum(['xlsx', 'csv']).default('xlsx'),
});

const TEMPLATE_HEADERS = [
  'categoria',
  'nome_produto',
  'descricao',
  'preco_reais',
  'praca_cozinha',
  'disponivel',
] as const;

const TEMPLATE_SAMPLE_ROWS = [
  ['Hambúrgueres', 'X-Burger Clássico', 'Blend 160g, queijo cheddar e molho da casa', '29,90', 'Chapa', 'SIM'],
  ['Bebidas', 'Refrigerante Lata 350ml', 'Coca-Cola, Guaraná ou Sprite bem gelado', '7,50', 'Bar', 'SIM'],
  ['Sobremesas', 'Brownie com Sorvete', 'Brownie artesanal servido quente com bola de creme', '22,00', 'Sobremesas', 'NAO'],
] as const;

type CanonicalColumn = (typeof TEMPLATE_HEADERS)[number];

const HEADER_ALIASES: Record<string, CanonicalColumn> = {
  categoria: 'categoria',
  category: 'categoria',
  nome_produto: 'nome_produto',
  nomeproduto: 'nome_produto',
  produto: 'nome_produto',
  nome: 'nome_produto',
  product: 'nome_produto',
  descricao: 'descricao',
  description: 'descricao',
  preco_reais: 'preco_reais',
  precoreais: 'preco_reais',
  preco: 'preco_reais',
  valor: 'preco_reais',
  price: 'preco_reais',
  praca_cozinha: 'praca_cozinha',
  pracacozinha: 'praca_cozinha',
  praca: 'praca_cozinha',
  estacao: 'praca_cozinha',
  station: 'praca_cozinha',
  disponivel: 'disponivel',
  available: 'disponivel',
  ativo: 'disponivel',
};

function normalizeKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeHeader(value: string): CanonicalColumn | null {
  const cleaned = value
    .replace(/^\uFEFF/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return HEADER_ALIASES[cleaned] ?? HEADER_ALIASES[cleaned.replace(/_/g, '')] ?? null;
}

function extractExcelCellValue(raw: unknown): { text: string; numeric: number | null } {
  if (raw === null || raw === undefined) return { text: '', numeric: null };
  if (typeof raw === 'number') {
    return { text: String(raw), numeric: Number.isFinite(raw) ? raw : null };
  }
  if (typeof raw === 'boolean') {
    return { text: raw ? 'SIM' : 'NAO', numeric: null };
  }
  if (typeof raw === 'string') {
    return { text: raw.trim(), numeric: null };
  }
  if (typeof raw === 'object') {
    const obj = raw as { text?: unknown; richText?: { text?: unknown }[]; result?: unknown };
    if (typeof obj.result === 'number' && Number.isFinite(obj.result)) {
      return { text: String(obj.result), numeric: obj.result };
    }
    if (typeof obj.result === 'string') {
      return { text: obj.result.trim(), numeric: null };
    }
    if (typeof obj.text === 'string') {
      return { text: obj.text.trim(), numeric: null };
    }
    if (Array.isArray(obj.richText)) {
      const joined = obj.richText
        .map((part) => (typeof part.text === 'string' ? part.text : ''))
        .join('')
        .trim();
      return { text: joined, numeric: null };
    }
  }
  return { text: String(raw).trim(), numeric: null };
}

/**
 * Converte valores como "29,90", "29.90", "R$ 1.250,50" ou número de célula Excel
 * em centavos inteiros (sem aritmética de ponto flutuante solta).
 */
function parsePriceToCents(cell: { text: string; numeric: number | null }): number | null {
  if (cell.numeric !== null) {
    if (!Number.isFinite(cell.numeric) || cell.numeric < 0 || cell.numeric > 100_000) return null;
    return Math.round(cell.numeric * 100);
  }

  const cleaned = cell.text.replace(/[R$\s\u00A0]/g, '').trim();
  if (!cleaned) return null;

  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    const lastComma = cleaned.lastIndexOf(',');
    const lastDot = cleaned.lastIndexOf('.');
    normalized =
      lastComma > lastDot
        ? cleaned.replace(/\./g, '').replace(',', '.')
        : cleaned.replace(/,/g, '');
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;

  const [wholePart, fracPart = ''] = normalized.split('.');
  const whole = Number.parseInt(wholePart ?? '0', 10);
  const cents = Number.parseInt(fracPart.padEnd(2, '0').slice(0, 2), 10);
  if (!Number.isFinite(whole) || !Number.isFinite(cents)) return null;

  const totalCents = whole * 100 + cents;
  if (totalCents < 0 || totalCents > 10_000_000) return null;
  return totalCents;
}

function parseAvailability(raw: string): boolean | null {
  const norm = normalizeKey(raw);
  if (!norm) return true;
  if (['sim', 's', 'yes', 'y', 'true', '1', 'ativo', 'disponivel'].includes(norm)) return true;
  if (['nao', 'n', 'no', 'false', '0', 'inativo', 'esgotado', 'indisponivel'].includes(norm)) return false;
  return null;
}

/** Parser CSV compatível com vírgula (`,`) e ponto-e-vírgula (`;` do Excel pt-BR) e campos entre aspas. */
function parseCsvRecords(content: string): string[][] {
  const text = content.replace(/^\uFEFF/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const semicolons = (firstLine.match(/;/g) ?? []).length;
  const commas = (firstLine.match(/,/g) ?? []).length;
  const delimiter = semicolons >= commas && semicolons > 0 ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field.trim());
      field = '';
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell !== '')) rows.push(row);
  }

  return rows;
}

interface ParsedSpreadsheetRow {
  rowNumber: number;
  cells: Partial<Record<CanonicalColumn, { text: string; numeric: number | null }>>;
}

async function extractRowsFromBuffer(fileName: string, buffer: Buffer): Promise<ParsedSpreadsheetRow[]> {
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.csv')) {
    const records = parseCsvRecords(buffer.toString('utf8'));
    const headerRow = records[0];
    if (!headerRow || headerRow.length === 0) {
      throw badRequest('A planilha CSV está vazia');
    }

    const colMap = new Map<number, CanonicalColumn>();
    headerRow.forEach((col, idx) => {
      const mapped = normalizeHeader(col);
      if (mapped) colMap.set(idx, mapped);
    });

    if (!colMap.size || !Array.from(colMap.values()).includes('nome_produto')) {
      throw badRequest(
        'Cabeçalho inválido. Utilize a planilha modelo com as colunas: categoria, nome_produto, descricao, preco_reais, praca_cozinha, disponivel.',
      );
    }

    const dataRows = records.slice(1);
    if (dataRows.length === 0) throw badRequest('A planilha não possui linhas de produtos abaixo do cabeçalho');
    if (dataRows.length > MAX_IMPORT_ROWS) {
      throw badRequest(`Limite máximo de ${MAX_IMPORT_ROWS} linhas por importação (arquivo tem ${dataRows.length})`);
    }

    return dataRows.map((cols, idx) => {
      const cells: Partial<Record<CanonicalColumn, { text: string; numeric: number | null }>> = {};
      colMap.forEach((canonical, colIdx) => {
        cells[canonical] = { text: (cols[colIdx] ?? '').trim(), numeric: null };
      });
      return { rowNumber: idx + 2, cells };
    });
  }

  if (lower.endsWith('.xlsx')) {
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.read(Readable.from(buffer));
    } catch {
      throw badRequest('Arquivo .xlsx inválido ou corrompido');
    }

    const sheet = workbook.worksheets[0];
    if (!sheet || sheet.rowCount < 2) {
      throw badRequest('A planilha Excel está vazia ou não possui linhas abaixo do cabeçalho');
    }

    const headerRow = sheet.getRow(1);
    const colMap = new Map<number, CanonicalColumn>();
    headerRow.eachCell((cell, colNumber) => {
      const { text } = extractExcelCellValue(cell.value);
      const mapped = normalizeHeader(text);
      if (mapped) colMap.set(colNumber, mapped);
    });

    if (!colMap.size || !Array.from(colMap.values()).includes('nome_produto')) {
      throw badRequest(
        'Cabeçalho inválido. Utilize a planilha modelo com as colunas: categoria, nome_produto, descricao, preco_reais, praca_cozinha, disponivel.',
      );
    }

    const parsedRows: ParsedSpreadsheetRow[] = [];
    for (let r = 2; r <= sheet.rowCount; r++) {
      const row = sheet.getRow(r);
      const cells: Partial<Record<CanonicalColumn, { text: string; numeric: number | null }>> = {};
      let hasAnyValue = false;

      colMap.forEach((canonical, colNumber) => {
        const extracted = extractExcelCellValue(row.getCell(colNumber).value);
        if (extracted.text !== '') hasAnyValue = true;
        cells[canonical] = extracted;
      });

      if (!hasAnyValue) continue;
      parsedRows.push({ rowNumber: r, cells });

      if (parsedRows.length > MAX_IMPORT_ROWS) {
        throw badRequest(`Limite máximo de ${MAX_IMPORT_ROWS} linhas por importação`);
      }
    }

    if (parsedRows.length === 0) {
      throw badRequest('Nenhuma linha de produto preenchida foi encontrada na planilha');
    }

    return parsedRows;
  }

  throw badRequest('Formato não suportado. Envie um arquivo .xlsx ou .csv');
}

export function registerMenuImportRoutes(app: FastifyInstance, ctx: AppContext) {
  const notifyMenuChanged = (tenantId: string) => ctx.io.to(tenantRoom(tenantId)).emit('menu:changed');

  /** Download da planilha modelo (.xlsx ou .csv). */
  app.get('/menu/import/template', async (request, reply) => {
    await requireTenant(ctx, request, 'menu:manage');
    const { format } = templateQuerySchema.parse(request.query);

    if (format === 'csv') {
      const lines = [
        TEMPLATE_HEADERS.join(';'),
        ...TEMPLATE_SAMPLE_ROWS.map((row) =>
          row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(';'),
        ),
      ];
      const csv = `\uFEFF${lines.join('\r\n')}\r\n`;
      return reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header('content-disposition', 'attachment; filename="trono-modelo-cardapio.csv"')
        .send(csv);
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'TRONO';
    const sheet = workbook.addWorksheet('Cardápio TRONO');

    sheet.columns = [
      { header: 'categoria', key: 'categoria', width: 20 },
      { header: 'nome_produto', key: 'nome_produto', width: 28 },
      { header: 'descricao', key: 'descricao', width: 46 },
      { header: 'preco_reais', key: 'preco_reais', width: 15 },
      { header: 'praca_cozinha', key: 'praca_cozinha', width: 18 },
      { header: 'disponivel', key: 'disponivel', width: 14 },
    ];

    const header = sheet.getRow(1);
    header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B1320' } };

    for (const sample of TEMPLATE_SAMPLE_ROWS) {
      sheet.addRow([...sample]);
    }

    const rawBuffer = await workbook.xlsx.writeBuffer();
    const outBuffer = Buffer.from(new Uint8Array(rawBuffer as ArrayBuffer));

    return reply
      .header('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('content-disposition', 'attachment; filename="trono-modelo-cardapio.xlsx"')
      .send(outBuffer);
  });

  /** Pré-visualização (Dry-Run): valida todas as linhas sem gravar no PostgreSQL. */
  app.post('/menu/import/preview', { bodyLimit: 10 * 1024 * 1024 }, async (request): Promise<MenuImportPreviewDTO> => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:manage');
    const input = menuImportFileSchema.parse(request.body);

    const cleanBase64 = input.fileBase64.includes(',')
      ? (input.fileBase64.split(',').pop() ?? '')
      : input.fileBase64;
    const buffer = Buffer.from(cleanBase64, 'base64');

    if (buffer.length === 0) throw badRequest('Arquivo enviado está vazio');
    if (buffer.length > MAX_FILE_BYTES) throw badRequest('O arquivo excede o limite máximo de 5 MB');

    const spreadsheetRows = await extractRowsFromBuffer(input.fileName, buffer);

    const [existingCategories, existingProducts, existingStations] = await Promise.all([
      ctx.db.select().from(category).where(eq(category.tenantId, tenantId)),
      ctx.db.select().from(product).where(eq(product.tenantId, tenantId)),
      ctx.db.select().from(station).where(eq(station.tenantId, tenantId)),
    ]);

    const categoryByNorm = new Map(existingCategories.map((c) => [normalizeKey(c.name), c]));
    const categoryNameById = new Map(existingCategories.map((c) => [c.id, c.name]));
    const stationByNorm = new Map(existingStations.map((s) => [normalizeKey(s.name), s]));

    const existingProductKeys = new Set<string>();
    for (const p of existingProducts) {
      const catName = categoryNameById.get(p.categoryId);
      if (catName) {
        existingProductKeys.add(`${normalizeKey(catName)}::${normalizeKey(p.name)}`);
      }
    }

    const missingCategoriesMap = new Map<string, string>();
    const missingStationsMap = new Map<string, string>();
    const previewRows: MenuImportPreviewRowDTO[] = [];

    let validRows = 0;
    let createCount = 0;
    let updateCount = 0;
    let errorCount = 0;

    for (const item of spreadsheetRows) {
      const errors: string[] = [];
      const categoryName = item.cells.categoria?.text.trim() ?? '';
      const productName = item.cells.nome_produto?.text.trim() ?? '';
      const descriptionRaw = item.cells.descricao?.text.trim() ?? '';
      const priceCell = item.cells.preco_reais ?? { text: '', numeric: null };
      const stationRaw = item.cells.praca_cozinha?.text.trim() ?? '';
      const availRaw = item.cells.disponivel?.text.trim() ?? '';

      if (!categoryName) errors.push('Coluna "categoria" obrigatória');
      else if (categoryName.length > 80) errors.push('Categoria excede 80 caracteres');

      if (!productName) errors.push('Coluna "nome_produto" obrigatória');
      else if (productName.length > 120) errors.push('Nome do produto excede 120 caracteres');

      if (descriptionRaw.length > 500) errors.push('Descrição excede 500 caracteres');
      if (stationRaw.length > 80) errors.push('Praça da cozinha excede 80 caracteres');

      const priceCents = parsePriceToCents(priceCell);
      if (priceCents === null) {
        errors.push(`Preço inválido "${priceCell.text || '(vazio)'}" (use ex.: 29,90)`);
      }

      const parsedAvail = parseAvailability(availRaw);
      if (parsedAvail === null) {
        errors.push(`Valor inválido em "disponivel": "${availRaw}" (use SIM ou NAO)`);
      }

      if (errors.length > 0) {
        errorCount += 1;
        previewRows.push({
          rowNumber: item.rowNumber,
          categoryName,
          productName,
          description: descriptionRaw || null,
          priceCents,
          stationName: stationRaw || null,
          isAvailable: parsedAvail ?? true,
          action: 'ERROR',
          errors,
        });
        continue;
      }

      const normCat = normalizeKey(categoryName);
      if (!categoryByNorm.has(normCat) && !missingCategoriesMap.has(normCat)) {
        missingCategoriesMap.set(normCat, categoryName);
      }

      if (stationRaw) {
        const normStation = normalizeKey(stationRaw);
        if (!stationByNorm.has(normStation) && !missingStationsMap.has(normStation)) {
          missingStationsMap.set(normStation, stationRaw);
        }
      }

      const compositeKey = `${normCat}::${normalizeKey(productName)}`;
      const action: 'CREATE' | 'UPDATE' = existingProductKeys.has(compositeKey) ? 'UPDATE' : 'CREATE';
      if (action === 'CREATE') createCount += 1;
      else updateCount += 1;
      validRows += 1;

      previewRows.push({
        rowNumber: item.rowNumber,
        categoryName,
        productName,
        description: descriptionRaw || null,
        priceCents,
        stationName: stationRaw || null,
        isAvailable: parsedAvail ?? true,
        action,
        errors: [],
      });
    }

    return {
      fileName: input.fileName,
      totalRows: spreadsheetRows.length,
      validRows,
      createCount,
      updateCount,
      errorCount,
      missingCategories: Array.from(missingCategoriesMap.values()),
      missingStations: Array.from(missingStationsMap.values()),
      rows: previewRows,
    };
  });

  /** Confirmação transacional: grava categorias, praças e produtos válidos no PostgreSQL. */
  app.post('/menu/import/commit', async (request): Promise<MenuImportCommitResponseDTO> => {
    const { tenantId, userId } = await requireTenant(ctx, request, 'menu:manage');
    const input = menuImportCommitSchema.parse(request.body);

    const result = await ctx.db.transaction(async (tx) => {
      const [existingStations, existingCategories, existingProducts] = await Promise.all([
        tx.select().from(station).where(eq(station.tenantId, tenantId)),
        tx.select().from(category).where(eq(category.tenantId, tenantId)),
        tx.select().from(product).where(eq(product.tenantId, tenantId)),
      ]);

      const stationByNorm = new Map(existingStations.map((s) => [normalizeKey(s.name), s]));
      const categoryByNorm = new Map(existingCategories.map((c) => [normalizeKey(c.name), c]));
      const categoryById = new Map(existingCategories.map((c) => [c.id, c]));

      const productByKey = new Map<string, typeof product.$inferSelect>();
      for (const p of existingProducts) {
        const cat = categoryById.get(p.categoryId);
        if (cat) {
          productByKey.set(`${normalizeKey(cat.name)}::${normalizeKey(p.name)}`, p);
        }
      }

      let createdStations = 0;
      let createdCategories = 0;
      let createdProducts = 0;
      let updatedProducts = 0;
      let nextStationPos = existingStations.length;
      let nextCategoryPos = existingCategories.length;
      let nextProductPos = existingProducts.length;

      for (const row of input.rows) {
        let resolvedStationId: string | null = null;
        if (row.stationName && row.stationName.trim() !== '') {
          const stName = row.stationName.trim();
          const normSt = normalizeKey(stName);
          const foundStation = stationByNorm.get(normSt);
          if (foundStation) {
            resolvedStationId = foundStation.id;
          } else if (input.createMissingCategoriesAndStations) {
            const [createdSt] = await tx
              .insert(station)
              .values({
                tenantId,
                name: stName,
                position: nextStationPos++,
                isActive: true,
              })
              .returning();
            if (!createdSt) throw new Error('Falha ao criar praça durante importação');
            stationByNorm.set(normSt, createdSt);
            resolvedStationId = createdSt.id;
            createdStations += 1;
          }
        }

        const catName = row.categoryName.trim();
        const normCat = normalizeKey(catName);
        let resolvedCategory = categoryByNorm.get(normCat);

        if (!resolvedCategory) {
          if (!input.createMissingCategoriesAndStations) {
            throw badRequest(
              `Categoria "${catName}" não existe no cardápio. Ative a criação automática ou cadastre-a antes.`,
            );
          }
          const [createdCat] = await tx
            .insert(category)
            .values({
              tenantId,
              name: catName,
              stationId: resolvedStationId,
              position: nextCategoryPos++,
              isActive: true,
            })
            .returning();
          if (!createdCat) throw new Error('Falha ao criar categoria durante importação');
          categoryByNorm.set(normCat, createdCat);
          categoryById.set(createdCat.id, createdCat);
          resolvedCategory = createdCat;
          createdCategories += 1;
        }

        const prodName = row.productName.trim();
        const prodKey = `${normCat}::${normalizeKey(prodName)}`;
        const existingProd = productByKey.get(prodKey);

        if (existingProd) {
          const [updated] = await tx
            .update(product)
            .set({
              description: row.description ?? null,
              priceCents: row.priceCents,
              stationId: resolvedStationId ?? existingProd.stationId,
              isAvailable: row.isAvailable,
            })
            .where(and(eq(product.id, existingProd.id), eq(product.tenantId, tenantId)))
            .returning();
          if (updated) {
            productByKey.set(prodKey, updated);
            updatedProducts += 1;
          }
        } else {
          const [createdProd] = await tx
            .insert(product)
            .values({
              tenantId,
              categoryId: resolvedCategory.id,
              stationId: resolvedStationId,
              name: prodName,
              description: row.description ?? null,
              priceCents: row.priceCents,
              isAvailable: row.isAvailable,
              position: nextProductPos++,
            })
            .returning();
          if (!createdProd) throw new Error('Falha ao criar produto durante importação');
          productByKey.set(prodKey, createdProd);
          createdProducts += 1;
        }
      }

      await AuditService.recordAuditLog(tx, {
        actorUserId: userId,
        actorScope: 'TENANT',
        targetTenantId: tenantId,
        action: 'MENU_IMPORTED',
        metadataJson: {
          createdCategories,
          createdStations,
          createdProducts,
          updatedProducts,
          skippedErrors: input.skippedErrors,
        },
        ipAddress: request.ip,
      });

      return {
        createdCategories,
        createdStations,
        createdProducts,
        updatedProducts,
        skippedErrors: input.skippedErrors,
      };
    });

    notifyMenuChanged(tenantId);
    return result;
  });
}