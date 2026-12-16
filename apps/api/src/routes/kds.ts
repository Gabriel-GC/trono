import {
  and,
  asc,
  category,
  eq,
  inArray,
  order,
  product,
  station,
  tenant,
  terminal,
  type DbOrTx,
} from "@trono/database";
import {
  ORDER_STATUS_LABELS,
  canTransitionOrder,
  idSchema,
  kdsUpdateOrderStatusSchema,
  tenantRoom,
  type KdsOrderDTO,
  type KdsQueueDTO,
  type OrderDTO,
} from "@trono/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppContext } from "../context.js";
import { conflict, notFound } from "../errors.js";
import { requireTerminalAuth } from "../guards.js";
import { toOrderDTO } from "../mappers.js";

const paramsSchema = z.object({ id: idSchema });

async function loadOrder(
  db: DbOrTx,
  tenantId: string,
  orderId: string,
): Promise<OrderDTO | null> {
  const row = await db.query.order.findFirst({
    where: and(eq(order.id, orderId), eq(order.tenantId, tenantId)),
    with: { items: true },
  });
  return row ? toOrderDTO(row) : null;
}

export function registerKdsRoutes(app: FastifyInstance, ctx: AppContext) {
  /** Fila ativa de preparo da Cozinha (KDS), filtrada pela praça do monitor quando configurada. */
  app.get("/api/kds/orders", async (request): Promise<KdsQueueDTO> => {
    const termCtx = await requireTerminalAuth(ctx, request, "KDS");

    const [[termRow], activeOrders, stationRows] = await Promise.all([
      ctx.db
        .select({
          terminal,
          tenantName: tenant.name,
          tenantSlug: tenant.slug,
          stationName: station.name,
        })
        .from(terminal)
        .innerJoin(tenant, eq(tenant.id, terminal.tenantId))
        .leftJoin(station, eq(station.id, terminal.stationId))
        .where(
          and(
            eq(terminal.id, termCtx.terminalId),
            eq(terminal.tenantId, termCtx.tenantId),
          ),
        )
        .limit(1),
      ctx.db.query.order.findMany({
        where: and(
          eq(order.tenantId, termCtx.tenantId),
          inArray(order.status, ["PENDING", "PREPARING", "READY"]),
        ),
        with: { items: true },
        orderBy: asc(order.createdAt),
        limit: 100,
      }),
      ctx.db
        .select({ id: station.id, name: station.name })
        .from(station)
        .where(eq(station.tenantId, termCtx.tenantId)),
    ]);

    if (!termRow) throw notFound("Terminal KDS não encontrado");

    const stationNameById = new Map(stationRows.map((s) => [s.id, s.name]));

    const productIds = [
      ...new Set(
        activeOrders
          .flatMap((o) => o.items.map((i) => i.productId))
          .filter((id): id is string => Boolean(id)),
      ),
    ];

    const productStationRows =
      productIds.length > 0
        ? await ctx.db
            .select({
              productId: product.id,
              productStationId: product.stationId,
              categoryStationId: category.stationId,
            })
            .from(product)
            .leftJoin(category, eq(category.id, product.categoryId))
            .where(
              and(
                eq(product.tenantId, termCtx.tenantId),
                inArray(product.id, productIds),
              ),
            )
        : [];

    const stationByProductId = new Map<string, string | null>(
      productStationRows.map((row) => [
        row.productId,
        row.productStationId ?? row.categoryStationId ?? null,
      ]),
    );

    const kdsOrders: KdsOrderDTO[] = [];
    for (const o of activeOrders) {
      const enrichedItems = o.items.map((item) => {
        const resolvedStationId = item.productId
          ? (stationByProductId.get(item.productId) ?? null)
          : null;
        return {
          id: item.id,
          productId: item.productId,
          productName: item.productName,
          unitPriceCents: item.unitPriceCents,
          quantity: item.quantity,
          notes: item.notes,
          stationId: resolvedStationId,
          stationName: resolvedStationId
            ? (stationNameById.get(resolvedStationId) ?? null)
            : null,
        };
      });

      const visibleItems = termCtx.stationId
        ? enrichedItems.filter(
            (item) =>
              item.stationId === termCtx.stationId || item.stationId === null,
          )
        : enrichedItems;

      if (visibleItems.length === 0) continue;

      kdsOrders.push({
        id: o.id,
        number: o.number,
        status: o.status,
        channel: o.channel,
        customerName: o.customerName,
        notes: o.notes,
        totalCents: o.totalCents,
        items: visibleItems,
        createdAt: o.createdAt.toISOString(),
        updatedAt: o.updatedAt.toISOString(),
      });
    }

    await ctx.db
      .update(terminal)
      .set({ lastSeenAt: new Date() })
      .where(eq(terminal.id, termCtx.terminalId));

    return {
      terminal: {
        id: termRow.terminal.id,
        tenantId: termRow.terminal.tenantId,
        tenantName: termRow.tenantName,
        tenantSlug: termRow.tenantSlug,
        name: termRow.terminal.name,
        type: termRow.terminal.type,
        stationId: termRow.terminal.stationId,
        stationName: termRow.stationName ?? null,
        tableOrLabel: termRow.terminal.tableOrLabel,
        accessCode: termRow.terminal.accessCode,
      },
      orders: kdsOrders,
    };
  });

  /** Avança o status de preparo de um pedido diretamente pelo monitor KDS. */
  app.patch(
    "/api/kds/orders/:id/status",
    async (request): Promise<OrderDTO> => {
      const termCtx = await requireTerminalAuth(ctx, request, "KDS");
      const { id } = paramsSchema.parse(request.params);
      const { status } = kdsUpdateOrderStatusSchema.parse(request.body);

      const dto = await ctx.db.transaction(async (tx) => {
        const [current] = await tx
          .select({ status: order.status })
          .from(order)
          .where(and(eq(order.id, id), eq(order.tenantId, termCtx.tenantId)))
          .for("update");
        if (!current) throw notFound("Pedido não encontrado");

        if (!canTransitionOrder(current.status, status)) {
          throw conflict(
            `Transição inválida: ${ORDER_STATUS_LABELS[current.status]} → ${ORDER_STATUS_LABELS[status]}`,
          );
        }

        await tx
          .update(order)
          .set({ status })
          .where(and(eq(order.id, id), eq(order.tenantId, termCtx.tenantId)));

        await tx
          .update(terminal)
          .set({ lastSeenAt: new Date() })
          .where(eq(terminal.id, termCtx.terminalId));

        const result = await loadOrder(tx, termCtx.tenantId, id);
        if (!result) throw notFound("Pedido não encontrado");
        return result;
      });

      ctx.io.to(tenantRoom(termCtx.tenantId)).emit("order:updated", dto);
      return dto;
    },
  );
}
