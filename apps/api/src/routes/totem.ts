import {
  and,
  asc,
  category,
  eq,
  inArray,
  order,
  orderItem,
  product,
  sql,
  tenant,
  terminal,
  type DbOrTx,
} from "@trono/database";
import {
  idSchema,
  tenantRoom,
  totemCreateOrderSchema,
  type OrderChannel,
  type OrderDTO,
  type TotemMenuDTO,
} from "@trono/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppContext } from "../context.js";
import { HttpError, badRequest, conflict, notFound } from "../errors.js";
import { requireTerminalAuth } from "../guards.js";
import { toCategoryDTO, toOrderDTO, toProductDTO } from "../mappers.js";

const paramsSchema = z.object({ id: idSchema });

const totemIdempotencyRedisKey = (tenantId: string, key: string) =>
  `trono:idemp:totem:${tenantId}:${key}`;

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

function resolveChannelFromLabel(tableOrLabel: string | null): OrderChannel {
  if (tableOrLabel && /mesa/i.test(tableOrLabel)) return "TABLE";
  return "KIOSK";
}

function buildCustomerLabel(
  customerName: string | null | undefined,
  tableOrLabel: string | null,
): string | null {
  const cleanCustomer = customerName?.trim() || null;
  const cleanTable = tableOrLabel?.trim() || null;
  if (cleanCustomer && cleanTable) return `${cleanCustomer} (${cleanTable})`;
  return cleanCustomer ?? cleanTable;
}

export function registerTotemRoutes(app: FastifyInstance, ctx: AppContext) {
  /** Cardápio completo do estabelecimento para o Totem / Tablet (`CONSUMER`). */
  app.get("/api/totem/menu", async (request): Promise<TotemMenuDTO> => {
    const termCtx = await requireTerminalAuth(ctx, request, "CONSUMER");

    const [[termRow], categoryRows, productRows] = await Promise.all([
      ctx.db
        .select({
          terminal,
          tenantName: tenant.name,
          tenantSlug: tenant.slug,
        })
        .from(terminal)
        .innerJoin(tenant, eq(tenant.id, terminal.tenantId))
        .where(
          and(
            eq(terminal.id, termCtx.terminalId),
            eq(terminal.tenantId, termCtx.tenantId),
          ),
        )
        .limit(1),
      ctx.db
        .select()
        .from(category)
        .where(
          and(
            eq(category.tenantId, termCtx.tenantId),
            eq(category.isActive, true),
          ),
        )
        .orderBy(asc(category.position), asc(category.name)),
      ctx.db
        .select()
        .from(product)
        .where(eq(product.tenantId, termCtx.tenantId))
        .orderBy(asc(product.position), asc(product.name)),
    ]);

    if (!termRow) throw notFound("Terminal não encontrado");

    const activeCategoryIds = new Set(categoryRows.map((c) => c.id));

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
        stationName: null,
        tableOrLabel: termRow.terminal.tableOrLabel,
        accessCode: termRow.terminal.accessCode,
      },
      categories: categoryRows.map(toCategoryDTO),
      products: productRows
        .filter((p) => activeCategoryIds.has(p.categoryId))
        .map((p) => ({
          ...toProductDTO(p),
          stationId: p.stationId,
        })),
    };
  });

  /** Consulta o estado atual de um pedido recém-criado no Totem. */
  app.get("/api/totem/orders/:id", async (request): Promise<OrderDTO> => {
    const termCtx = await requireTerminalAuth(ctx, request, "CONSUMER");
    const { id } = paramsSchema.parse(request.params);
    const dto = await loadOrder(ctx.db, termCtx.tenantId, id);
    if (!dto) throw notFound("Pedido não encontrado");
    return dto;
  });

  /**
   * Cria pedido a partir de um Totem / Tablet de mesa (`CONSUMER`).
   * - Preços e disponibilidade sempre revalidados no servidor (`priceCents`).
   * - Idempotência via `idempotencyKey` no Redis evita pedidos duplicados.
   */
  app.post("/api/totem/orders", async (request, reply): Promise<OrderDTO> => {
    const termCtx = await requireTerminalAuth(ctx, request, "CONSUMER");
    const input = totemCreateOrderSchema.parse(request.body);

    const idemKey = input.idempotencyKey
      ? totemIdempotencyRedisKey(termCtx.tenantId, input.idempotencyKey)
      : null;

    if (idemKey) {
      const existing = await ctx.redis.get(idemKey);
      if (existing && existing !== "LOCK") {
        const prevOrder = await loadOrder(ctx.db, termCtx.tenantId, existing);
        if (prevOrder) return reply.status(200).send(prevOrder);
      }
      if (existing === "LOCK") {
        throw conflict(
          "Este pedido já está sendo processado. Aguarde um instante.",
        );
      }
      const acquired = await ctx.redis.set(idemKey, "LOCK", "EX", 60, "NX");
      if (!acquired) {
        throw conflict(
          "Este pedido já está sendo processado. Aguarde um instante.",
        );
      }
    }

    try {
      const dto = await ctx.db.transaction(async (tx) => {
        const productIds = [...new Set(input.items.map((i) => i.productId))];
        const products = await tx
          .select({
            id: product.id,
            name: product.name,
            priceCents: product.priceCents,
            isAvailable: product.isAvailable,
            categoryActive: category.isActive,
          })
          .from(product)
          .innerJoin(category, eq(category.id, product.categoryId))
          .where(
            and(
              eq(product.tenantId, termCtx.tenantId),
              inArray(product.id, productIds),
            ),
          );

        const byId = new Map(products.map((p) => [p.id, p]));
        const unavailableNames: string[] = [];

        const lines = input.items.map((item) => {
          const p = byId.get(item.productId);
          if (!p)
            throw badRequest(
              "Um dos itens selecionados não existe mais no cardápio",
            );
          if (!p.isAvailable || !p.categoryActive) {
            unavailableNames.push(p.name);
          }
          return { ...item, product: p };
        });

        if (unavailableNames.length > 0) {
          const uniqueNames = [...new Set(unavailableNames)];
          throw new HttpError(
            409,
            "PRODUCT_UNAVAILABLE",
            `Itens indisponíveis no momento: ${uniqueNames.join(", ")}. Remova-os do carrinho para continuar.`,
          );
        }

        const totalCents = lines.reduce(
          (sum, l) => sum + l.product.priceCents * l.quantity,
          0,
        );

        const [seq] = await tx
          .update(tenant)
          .set({ orderSeq: sql`${tenant.orderSeq} + 1` })
          .where(eq(tenant.id, termCtx.tenantId))
          .returning({ value: tenant.orderSeq });
        if (!seq) throw notFound("Estabelecimento não encontrado");

        const [created] = await tx
          .insert(order)
          .values({
            tenantId: termCtx.tenantId,
            number: seq.value,
            channel: resolveChannelFromLabel(termCtx.tableOrLabel),
            customerName: buildCustomerLabel(
              input.customerName,
              termCtx.tableOrLabel,
            ),
            notes: input.notes?.trim() || null,
            totalCents,
          })
          .returning({ id: order.id });
        if (!created) throw new Error("Falha ao criar pedido");

        await tx.insert(orderItem).values(
          lines.map((l) => ({
            orderId: created.id,
            productId: l.product.id,
            productName: l.product.name,
            unitPriceCents: l.product.priceCents,
            quantity: l.quantity,
            notes: l.notes?.trim() || null,
          })),
        );

        await tx
          .update(terminal)
          .set({ lastSeenAt: new Date() })
          .where(eq(terminal.id, termCtx.terminalId));

        const result = await loadOrder(tx, termCtx.tenantId, created.id);
        if (!result) throw new Error("Pedido criado não encontrado");
        return result;
      });

      if (idemKey) {
        await ctx.redis.set(idemKey, dto.id, "EX", 60 * 60 * 6);
      }

      ctx.io.to(tenantRoom(termCtx.tenantId)).emit("order:created", dto);
      return reply.status(201).send(dto);
    } catch (err) {
      if (idemKey) {
        await ctx.redis.del(idemKey);
      }
      throw err;
    }
  });
}
