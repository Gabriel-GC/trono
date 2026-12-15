import { and, desc, eq, inArray, order, orderItem, product, sql, tenant, type DbOrTx } from '@trono/database';
import {
  can,
  canTransitionOrder,
  createOrderSchema,
  idSchema,
  listOrdersQuerySchema,
  tenantRoom,
  updateOrderStatusSchema,
  ORDER_STATUS_LABELS,
  type OrderDTO,
} from '@trono/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { badRequest, conflict, forbidden, notFound } from '../errors.js';
import { requireTenant } from '../guards.js';
import { toOrderDTO } from '../mappers.js';

const paramsSchema = z.object({ id: idSchema });

async function loadOrder(db: DbOrTx, tenantId: string, orderId: string): Promise<OrderDTO | null> {
  const row = await db.query.order.findFirst({
    where: and(eq(order.id, orderId), eq(order.tenantId, tenantId)),
    with: { items: true },
  });
  return row ? toOrderDTO(row) : null;
}

export function registerOrderRoutes(app: FastifyInstance, ctx: AppContext) {
  app.get('/orders', async (request): Promise<OrderDTO[]> => {
    const { tenantId } = await requireTenant(ctx, request, 'orders:read');
    const { status, limit } = listOrdersQuerySchema.parse(request.query);
    const rows = await ctx.db.query.order.findMany({
      where:
        status && status.length > 0
          ? and(eq(order.tenantId, tenantId), inArray(order.status, status))
          : eq(order.tenantId, tenantId),
      with: { items: true },
      orderBy: desc(order.createdAt),
      limit,
    });
    return rows.map(toOrderDTO);
  });

  app.get('/orders/:id', async (request): Promise<OrderDTO> => {
    const { tenantId } = await requireTenant(ctx, request, 'orders:read');
    const { id } = paramsSchema.parse(request.params);
    const dto = await loadOrder(ctx.db, tenantId, id);
    if (!dto) throw notFound('Pedido não encontrado');
    return dto;
  });

  /**
   * Cria um pedido. Preços e nomes vêm SEMPRE do banco (nunca do cliente),
   * o total é calculado no servidor e o número sequencial é gerado de forma
   * atômica na mesma transação.
   */
  app.post('/orders', async (request, reply) => {
    const { tenantId } = await requireTenant(ctx, request, 'orders:create');
    const input = createOrderSchema.parse(request.body);

    const dto = await ctx.db.transaction(async (tx) => {
      const productIds = [...new Set(input.items.map((i) => i.productId))];
      const products = await tx
        .select({ id: product.id, name: product.name, priceCents: product.priceCents, isAvailable: product.isAvailable })
        .from(product)
        .where(and(eq(product.tenantId, tenantId), inArray(product.id, productIds)));
      const byId = new Map(products.map((p) => [p.id, p]));

      const lines = input.items.map((item) => {
        const p = byId.get(item.productId);
        if (!p) throw badRequest(`Produto ${item.productId} não existe neste estabelecimento`);
        if (!p.isAvailable) throw conflict(`Produto indisponível: ${p.name}`);
        return { ...item, product: p };
      });
      const totalCents = lines.reduce((sum, l) => sum + l.product.priceCents * l.quantity, 0);

      const [seq] = await tx
        .update(tenant)
        .set({ orderSeq: sql`${tenant.orderSeq} + 1` })
        .where(eq(tenant.id, tenantId))
        .returning({ value: tenant.orderSeq });
      if (!seq) throw notFound('Estabelecimento não encontrado');

      const [created] = await tx
        .insert(order)
        .values({
          tenantId,
          number: seq.value,
          channel: input.channel,
          customerName: input.customerName ?? null,
          notes: input.notes ?? null,
          totalCents,
        })
        .returning({ id: order.id });
      if (!created) throw new Error('Falha ao criar pedido');

      await tx.insert(orderItem).values(
        lines.map((l) => ({
          orderId: created.id,
          productId: l.product.id,
          productName: l.product.name,
          unitPriceCents: l.product.priceCents,
          quantity: l.quantity,
          notes: l.notes ?? null,
        })),
      );

      const result = await loadOrder(tx, tenantId, created.id);
      if (!result) throw new Error('Pedido criado não encontrado');
      return result;
    });

    ctx.io.to(tenantRoom(tenantId)).emit('order:created', dto);
    return reply.status(201).send(dto);
  });

  /** Avança/cancela um pedido respeitando a máquina de estados (@trono/shared). */
  app.patch('/orders/:id/status', async (request): Promise<OrderDTO> => {
    const { tenantId, role } = await requireTenant(ctx, request, 'orders:update-status');
    const { id } = paramsSchema.parse(request.params);
    const { status } = updateOrderStatusSchema.parse(request.body);
    if (status === 'CANCELED' && !can(role, 'orders:cancel')) throw forbidden('Seu papel não pode cancelar pedidos');

    const dto = await ctx.db.transaction(async (tx) => {
      // Lock da linha: evita duas transições concorrentes sobre o mesmo pedido.
      const [current] = await tx
        .select({ status: order.status })
        .from(order)
        .where(and(eq(order.id, id), eq(order.tenantId, tenantId)))
        .for('update');
      if (!current) throw notFound('Pedido não encontrado');
      if (!canTransitionOrder(current.status, status)) {
        throw conflict(
          `Transição inválida: ${ORDER_STATUS_LABELS[current.status]} → ${ORDER_STATUS_LABELS[status]}`,
        );
      }
      await tx.update(order).set({ status }).where(and(eq(order.id, id), eq(order.tenantId, tenantId)));
      const result = await loadOrder(tx, tenantId, id);
      if (!result) throw notFound('Pedido não encontrado');
      return result;
    });

    ctx.io.to(tenantRoom(tenantId)).emit('order:updated', dto);
    return dto;
  });
}
