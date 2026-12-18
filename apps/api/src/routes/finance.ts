import {
  and,
  category,
  desc,
  eq,
  gte,
  inArray,
  lte,
  order,
  orderItem,
  product,
} from "@trono/database";
import {
  ORDER_STATUS_LABELS,
  financeDateQuerySchema,
  type FinanceCategoryMetricDTO,
  type FinanceSeriesPointDTO,
  type FinanceSummaryDTO,
  type FinanceTopProductDTO,
  type OrderChannel,
} from "@trono/shared";
import type { FastifyInstance } from "fastify";
import type { AppContext } from "../context.js";
import { badRequest } from "../errors.js";
import { requireTenant } from "../guards.js";

const MAX_RANGE_DAYS = 366;
const BRAZIL_TZ = "America/Sao_Paulo";

const CHANNEL_LABELS: Partial<Record<OrderChannel, string>> = {
  TABLE: "Mesa",
  COUNTER: "Balcão",
  KIOSK: "Totem",
  DELIVERY: "Delivery",
};

function getBrazilDateParts(input: Date | string): {
  ymd: string;
  ddmm: string;
  hour: string;
} {
  const date = input instanceof Date ? input : new Date(input);
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: BRAZIL_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  });
  const parts = formatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "00";
  const year = get("year");
  const month = get("month");
  const day = get("day");
  const rawHour = get("hour");
  const hour = rawHour === "24" ? "00" : rawHour;
  return {
    ymd: `${year}-${month}-${day}`,
    ddmm: `${day}/${month}`,
    hour,
  };
}

function resolveDateRange(
  rawFrom?: string,
  rawTo?: string,
): {
  from: string;
  to: string;
  fromDate: Date;
  toDate: Date;
  granularity: "hour" | "day";
} {
  const todayYmd = getBrazilDateParts(new Date()).ymd;
  const from = rawFrom ?? todayYmd;
  const to = rawTo ?? from;

  const fromDate = new Date(`${from}T00:00:00.000-03:00`);
  const toDate = new Date(`${to}T23:59:59.999-03:00`);

  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
    throw badRequest("Datas inválidas. Utilize o formato YYYY-MM-DD.");
  }
  if (fromDate > toDate) {
    throw badRequest("A data inicial não pode ser maior que a data final.");
  }

  const diffDays = Math.ceil(
    (toDate.getTime() - fromDate.getTime()) / (1000 * 60 * 60 * 24),
  );
  if (diffDays > MAX_RANGE_DAYS) {
    throw badRequest(
      `O intervalo máximo permitido para consulta é de ${MAX_RANGE_DAYS} dias.`,
    );
  }

  return {
    from,
    to,
    fromDate,
    toDate,
    granularity: from === to ? "hour" : "day",
  };
}

function buildEmptySeries(
  from: string,
  to: string,
  granularity: "hour" | "day",
): Map<string, FinanceSeriesPointDTO> {
  const map = new Map<string, FinanceSeriesPointDTO>();

  if (granularity === "hour") {
    for (let h = 0; h < 24; h++) {
      const key = String(h).padStart(2, "0");
      map.set(key, { key, label: `${key}h`, revenueCents: 0, ordersCount: 0 });
    }
    return map;
  }

  const cursor = new Date(`${from}T12:00:00.000-03:00`);
  const end = new Date(`${to}T12:00:00.000-03:00`);
  while (cursor <= end) {
    const { ymd, ddmm } = getBrazilDateParts(cursor);
    map.set(ymd, { key: ymd, label: ddmm, revenueCents: 0, ordersCount: 0 });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return map;
}

/** Protege células CSV contra CSV Formula Injection (`=`, `+`, `-`, `@`, `\t`, `\r`). */
function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function formatCentsPtBr(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

export function registerFinanceRoutes(app: FastifyInstance, ctx: AppContext) {
  /** Resumo financeiro consolidado do estabelecimento no período. */
  app.get("/finance/summary", async (request): Promise<FinanceSummaryDTO> => {
    const { tenantId } = await requireTenant(ctx, request, "finance:read");
    const query = financeDateQuerySchema.parse(request.query);
    const { from, to, fromDate, toDate, granularity } = resolveDateRange(
      query.from,
      query.to,
    );

    const orderRows = await ctx.db
      .select({
        id: order.id,
        status: order.status,
        totalCents: order.totalCents,
        createdAt: order.createdAt,
      })
      .from(order)
      .where(
        and(
          eq(order.tenantId, tenantId),
          gte(order.createdAt, fromDate),
          lte(order.createdAt, toDate),
        ),
      );

    let grossRevenueCents = 0;
    let validOrdersCount = 0;
    let canceledOrdersCount = 0;
    let canceledRevenueCents = 0;
    const validOrderIds: string[] = [];

    const seriesMap = buildEmptySeries(from, to, granularity);

    for (const row of orderRows) {
      if (row.status === "CANCELED") {
        canceledOrdersCount += 1;
        canceledRevenueCents += row.totalCents;
        continue;
      }

      validOrdersCount += 1;
      grossRevenueCents += row.totalCents;
      validOrderIds.push(row.id);

      const parts = getBrazilDateParts(row.createdAt);
      const bucketKey = granularity === "hour" ? parts.hour : parts.ymd;
      const bucket = seriesMap.get(bucketKey);
      if (bucket) {
        bucket.revenueCents += row.totalCents;
        bucket.ordersCount += 1;
      }
    }

    const averageTicketCents =
      validOrdersCount > 0
        ? Math.round(grossRevenueCents / validOrdersCount)
        : 0;

    const categoryMap = new Map<string, FinanceCategoryMetricDTO>();
    const productMap = new Map<
      string,
      { productName: string; quantitySold: number; revenueCents: number }
    >();

    if (validOrderIds.length > 0) {
      const itemRows = await ctx.db
        .select({
          productName: orderItem.productName,
          unitPriceCents: orderItem.unitPriceCents,
          quantity: orderItem.quantity,
          categoryName: category.name,
        })
        .from(orderItem)
        .leftJoin(product, eq(product.id, orderItem.productId))
        .leftJoin(category, eq(category.id, product.categoryId))
        .where(inArray(orderItem.orderId, validOrderIds));

      for (const item of itemRows) {
        const lineRevenue = item.unitPriceCents * item.quantity;

        const catName = item.categoryName ?? "Sem categoria";
        const catEntry = categoryMap.get(catName) ?? {
          categoryName: catName,
          revenueCents: 0,
          itemsSold: 0,
        };
        catEntry.revenueCents += lineRevenue;
        catEntry.itemsSold += item.quantity;
        categoryMap.set(catName, catEntry);

        const prodEntry = productMap.get(item.productName) ?? {
          productName: item.productName,
          quantitySold: 0,
          revenueCents: 0,
        };
        prodEntry.quantitySold += item.quantity;
        prodEntry.revenueCents += lineRevenue;
        productMap.set(item.productName, prodEntry);
      }
    }

    const revenueByCategory = Array.from(categoryMap.values()).sort(
      (a, b) => b.revenueCents - a.revenueCents,
    );

    const topProducts: FinanceTopProductDTO[] = Array.from(productMap.values())
      .sort(
        (a, b) =>
          b.revenueCents - a.revenueCents || b.quantitySold - a.quantitySold,
      )
      .slice(0, 10)
      .map((p) => ({
        ...p,
        sharePercent:
          grossRevenueCents > 0
            ? Math.round((p.revenueCents / grossRevenueCents) * 1000) / 10
            : 0,
      }));

    return {
      from,
      to,
      granularity,
      grossRevenueCents,
      validOrdersCount,
      averageTicketCents,
      canceledOrdersCount,
      canceledRevenueCents,
      revenueSeries: Array.from(seriesMap.values()),
      revenueByCategory,
      topProducts,
    };
  });

  /** Exportação CSV UTF-8 (com BOM para Excel pt-BR e proteção contra Formula Injection). */
  app.get("/finance/export.csv", async (request, reply) => {
    const { tenantId } = await requireTenant(ctx, request, "finance:read");
    const query = financeDateQuerySchema.parse(request.query);
    const { from, to, fromDate, toDate } = resolveDateRange(
      query.from,
      query.to,
    );

    const rows = await ctx.db.query.order.findMany({
      where: and(
        eq(order.tenantId, tenantId),
        gte(order.createdAt, fromDate),
        lte(order.createdAt, toDate),
      ),
      with: { items: true },
      orderBy: desc(order.createdAt),
    });

    const dtFormatter = new Intl.DateTimeFormat("pt-BR", {
      timeZone: BRAZIL_TZ,
      dateStyle: "short",
      timeStyle: "short",
    });

    let grossRevenueCents = 0;
    let validCount = 0;
    let canceledCount = 0;

    const header = [
      "Pedido",
      "Data/Hora",
      "Status",
      "Canal",
      "Cliente",
      "Itens",
      "Total (R$)",
      "Observações",
    ].map(escapeCsvCell);

    const lines: string[] = [header.join(";")];

    for (const o of rows) {
      if (o.status === "CANCELED") {
        canceledCount += 1;
      } else {
        validCount += 1;
        grossRevenueCents += o.totalCents;
      }

      const itemsSummary = o.items
        .map((i) => `${i.quantity}x ${i.productName}`)
        .join(" | ");
      const createdAtDate =
        o.createdAt instanceof Date ? o.createdAt : new Date(o.createdAt);
      lines.push(
        [
          `#${o.number}`,
          dtFormatter.format(createdAtDate),
          ORDER_STATUS_LABELS[o.status],
          CHANNEL_LABELS[o.channel] ?? o.channel,
          o.customerName ?? "",
          itemsSummary,
          formatCentsPtBr(o.totalCents),
          o.notes ?? "",
        ]
          .map(escapeCsvCell)
          .join(";"),
      );
    }

    lines.push("");
    lines.push(
      ["Resumo do Período", `${from} a ${to}`].map(escapeCsvCell).join(";"),
    );
    lines.push(["Pedidos Válidos", validCount].map(escapeCsvCell).join(";"));
    lines.push(
      ["Pedidos Cancelados", canceledCount].map(escapeCsvCell).join(";"),
    );
    lines.push(
      ["Faturamento Bruto (R$)", formatCentsPtBr(grossRevenueCents)]
        .map(escapeCsvCell)
        .join(";"),
    );

    const csv = `\uFEFF${lines.join("\r\n")}\r\n`;
    return reply
      .header("content-type", "text/csv; charset=utf-8")
      .header(
        "content-disposition",
        `attachment; filename="trono-financeiro-${from}-a-${to}.csv"`,
      )
      .send(csv);
  });
}
