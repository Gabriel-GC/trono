import { and, desc, eq, inArray, order } from '@trono/database';
import {
  can,
  createOrderSchema,
  idSchema,
  listOrdersQuerySchema,
  tenantRoom,
  updateOrderStatusSchema,
  type OrderDTO,
} from '@trono/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { forbidden, notFound } from '../errors.js';
import { requireTenant } from '../guards.js';
import { toOrderDTO } from '../mappers.js';
import { OrderService } from '../services/orders.js';

const paramsSchema = z.object({ id: idSchema });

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
    const dto = await OrderService.loadOrder(ctx.db, tenantId, id);
    if (!dto) throw notFound('Pedido não encontrado');
    return dto;
  });

  /**
   * Cria um pedido no balcão/painel. Preços, complementos e disponibilidade
   * são revalidados no servidor e o número sequencial é gerado atomicamente.
   */
  app.post('/orders', async (request, reply): Promise<OrderDTO> => {
    const { tenantId } = await requireTenant(ctx, request, 'orders:create');
    const input = createOrderSchema.parse(request.body);

    const dto = await OrderService.createTenantOrder(ctx.db, {
      tenantId,
      channel: input.channel,
      customerName: input.customerName ?? null,
      notes: input.notes ?? null,
      items: input.items,
    });

    ctx.io.to(tenantRoom(tenantId)).emit('order:created', dto);
    return reply.status(201).send(dto);
  });

  /** Avança/cancela um pedido respeitando a máquina de estados (@trono/shared). */
  app.patch('/orders/:id/status', async (request): Promise<OrderDTO> => {
    const { tenantId, role } = await requireTenant(ctx, request, 'orders:update-status');
    const { id } = paramsSchema.parse(request.params);
    const { status } = updateOrderStatusSchema.parse(request.body);
    if (status === 'CANCELED' && !can(role, 'orders:cancel')) {
      throw forbidden('Seu papel não pode cancelar pedidos');
    }

    const dto = await OrderService.transitionOrderStatus(ctx.db, {
      tenantId,
      orderId: id,
      nextStatus: status,
    });

    ctx.io.to(tenantRoom(tenantId)).emit('order:updated', dto);
    return dto;
  });
}
