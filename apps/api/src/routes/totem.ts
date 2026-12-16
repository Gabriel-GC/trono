import {
  and,
  asc,
  category,
  eq,
  inArray,
  modifier,
  modifierGroup,
  product,
  productModifierGroup,
  tenant,
  terminal,
} from '@trono/database';
import {
  idSchema,
  tenantRoom,
  totemCreateOrderSchema,
  type OrderChannel,
  type OrderDTO,
  type TotemMenuDTO,
} from '@trono/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { conflict, notFound } from '../errors.js';
import { requireTerminalAuth } from '../guards.js';
import { toCategoryDTO, toModifierGroupDTO, toProductDTO } from '../mappers.js';
import { OrderService } from '../services/orders.js';

const paramsSchema = z.object({ id: idSchema });

const totemIdempotencyRedisKey = (tenantId: string, key: string) =>
  `trono:idemp:totem:${tenantId}:${key}`;

function resolveChannelFromLabel(tableOrLabel: string | null): OrderChannel {
  if (tableOrLabel && /mesa/i.test(tableOrLabel)) return 'TABLE';
  return 'KIOSK';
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
  /** Cardápio completo do estabelecimento (com grupos de complementos) para o Totem / Tablet (`CONSUMER`). */
  app.get('/api/totem/menu', async (request): Promise<TotemMenuDTO> => {
    const termCtx = await requireTerminalAuth(ctx, request, 'CONSUMER');

    const [[termRow], categoryRows, productRows, groupRows, modifierRows] = await Promise.all([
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
      ctx.db
        .select()
        .from(modifierGroup)
        .where(and(eq(modifierGroup.tenantId, termCtx.tenantId), eq(modifierGroup.isActive, true)))
        .orderBy(asc(modifierGroup.position), asc(modifierGroup.name)),
      ctx.db
        .select()
        .from(modifier)
        .where(eq(modifier.tenantId, termCtx.tenantId))
        .orderBy(asc(modifier.position), asc(modifier.name)),
    ]);

    if (!termRow) throw notFound('Terminal não encontrado');

    const activeCategoryIds = new Set(categoryRows.map((c) => c.id));
    const activeProducts = productRows.filter((p) => activeCategoryIds.has(p.categoryId));
    const activeGroupIds = new Set(groupRows.map((g) => g.id));

    const links =
      activeProducts.length > 0
        ? await ctx.db
            .select()
            .from(productModifierGroup)
            .where(inArray(productModifierGroup.productId, activeProducts.map((p) => p.id)))
            .orderBy(asc(productModifierGroup.position))
        : [];

    const groupIdsByProduct = new Map<string, string[]>();
    for (const link of links) {
      if (!activeGroupIds.has(link.modifierGroupId)) continue;
      const list = groupIdsByProduct.get(link.productId) ?? [];
      list.push(link.modifierGroupId);
      groupIdsByProduct.set(link.productId, list);
    }

    const modifiersByGroup = new Map<string, (typeof modifierRows)[number][]>();
    for (const mod of modifierRows) {
      if (!activeGroupIds.has(mod.modifierGroupId)) continue;
      const list = modifiersByGroup.get(mod.modifierGroupId) ?? [];
      list.push(mod);
      modifiersByGroup.set(mod.modifierGroupId, list);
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
        stationName: null,
        tableOrLabel: termRow.terminal.tableOrLabel,
        accessCode: termRow.terminal.accessCode,
      },
      categories: categoryRows.map(toCategoryDTO),
      products: activeProducts.map((p) => toProductDTO(p, groupIdsByProduct.get(p.id) ?? [])),
      modifierGroups: groupRows.map((g) => toModifierGroupDTO(g, modifiersByGroup.get(g.id) ?? [])),
    };
  });

  /** Consulta o estado atual de um pedido recém-criado no Totem. */
  app.get('/api/totem/orders/:id', async (request): Promise<OrderDTO> => {
    const termCtx = await requireTerminalAuth(ctx, request, 'CONSUMER');
    const { id } = paramsSchema.parse(request.params);
    const dto = await OrderService.loadOrder(ctx.db, termCtx.tenantId, id);
    if (!dto) throw notFound('Pedido não encontrado');
    return dto;
  });

  /**
   * Cria pedido a partir de um Totem / Tablet de mesa (`CONSUMER`).
   * - Preços, complementos e disponibilidade sempre revalidados no servidor (`priceCents`).
   * - Idempotência via `idempotencyKey` no Redis evita pedidos duplicados.
   */
  app.post('/api/totem/orders', async (request, reply): Promise<OrderDTO> => {
    const termCtx = await requireTerminalAuth(ctx, request, 'CONSUMER');
    const input = totemCreateOrderSchema.parse(request.body);

    const idemKey = input.idempotencyKey
      ? totemIdempotencyRedisKey(termCtx.tenantId, input.idempotencyKey)
      : null;

    if (idemKey) {
      const existing = await ctx.redis.get(idemKey);
      if (existing && existing !== 'LOCK') {
        const prevOrder = await OrderService.loadOrder(ctx.db, termCtx.tenantId, existing);
        if (prevOrder) return reply.status(200).send(prevOrder);
      }
      if (existing === 'LOCK') {
        throw conflict('Este pedido já está sendo processado. Aguarde um instante.');
      }
      const acquired = await ctx.redis.set(idemKey, 'LOCK', 'EX', 60, 'NX');
      if (!acquired) {
        throw conflict('Este pedido já está sendo processado. Aguarde um instante.');
      }
    }

    try {
      const dto = await OrderService.createTenantOrder(ctx.db, {
        tenantId: termCtx.tenantId,
        channel: resolveChannelFromLabel(termCtx.tableOrLabel),
        customerName: buildCustomerLabel(input.customerName, termCtx.tableOrLabel),
        notes: input.notes ?? null,
        items: input.items,
        strictAvailabilityError: true,
        touchTerminalId: termCtx.terminalId,
      });

      if (idemKey) {
        await ctx.redis.set(idemKey, dto.id, 'EX', 60 * 60 * 6);
      }

      ctx.io.to(tenantRoom(termCtx.tenantId)).emit('order:created', dto);
      return reply.status(201).send(dto);
    } catch (err) {
      if (idemKey) {
        await ctx.redis.del(idemKey);
      }
      throw err;
    }
  });
}
