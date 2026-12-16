import {
  and,
  asc,
  category,
  eq,
  inArray,
  modifier,
  modifierGroup,
  order,
  orderItem,
  product,
  productModifierGroup,
  sql,
  tenant,
  terminal,
  type Database,
  type DbOrTx,
} from '@trono/database';
import {
  ORDER_STATUS_LABELS,
  canTransitionOrder,
  formatCents,
  type OrderChannel,
  type OrderDTO,
  type OrderItemInput,
  type OrderStatus,
} from '@trono/shared';
import { HttpError, badRequest, conflict, notFound } from '../errors.js';
import { toOrderDTO } from '../mappers.js';

export async function loadOrder(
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

export interface CreateTenantOrderParams {
  tenantId: string;
  channel: OrderChannel;
  customerName: string | null;
  notes: string | null;
  items: OrderItemInput[];
  /** No Totem, exige também que a categoria esteja ativa e retorna código PRODUCT_UNAVAILABLE. */
  strictAvailabilityError?: boolean;
  /** Atualiza `lastSeenAt` do terminal dentro da mesma transação quando originado de um Totem/KDS. */
  touchTerminalId?: string;
}

/**
 * Cria um pedido validando no servidor:
 * 1. Existência e disponibilidade de cada produto no tenant;
 * 2. Regras `minSelect` / `maxSelect` e disponibilidade dos grupos de complementos vinculados;
 * 3. Cálculo exato de `unitPriceCents` e `totalCents` em inteiros (`priceCents`);
 * 4. Incremento atômico de `tenant.orderSeq` na mesma transação PostgreSQL.
 */
export async function createTenantOrder(
  db: Database,
  params: CreateTenantOrderParams,
): Promise<OrderDTO> {
  return db.transaction(async (tx) => {
    const productIds = [...new Set(params.items.map((i) => i.productId))];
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
      .where(and(eq(product.tenantId, params.tenantId), inArray(product.id, productIds)));

    const productById = new Map(products.map((p) => [p.id, p]));
    const unavailableNames: string[] = [];

    for (const item of params.items) {
      const p = productById.get(item.productId);
      if (!p) {
        throw badRequest(
          params.strictAvailabilityError
            ? 'Um dos itens selecionados não existe mais no cardápio'
            : `Produto ${item.productId} não existe neste estabelecimento`,
        );
      }
      const available = params.strictAvailabilityError
        ? p.isAvailable && p.categoryActive
        : p.isAvailable;
      if (!available) {
        unavailableNames.push(p.name);
      }
    }

    if (unavailableNames.length > 0) {
      const uniqueNames = [...new Set(unavailableNames)];
      if (params.strictAvailabilityError) {
        throw new HttpError(
          409,
          'PRODUCT_UNAVAILABLE',
          `Itens indisponíveis no momento: ${uniqueNames.join(', ')}. Remova-os do carrinho para continuar.`,
        );
      }
      throw conflict(`Produto indisponível: ${uniqueNames.join(', ')}`);
    }

    // Carrega grupos de complementos ativos vinculados aos produtos do pedido
    const links =
      productIds.length > 0
        ? await tx
            .select({
              productId: productModifierGroup.productId,
              group: modifierGroup,
            })
            .from(productModifierGroup)
            .innerJoin(
              modifierGroup,
              and(
                eq(modifierGroup.id, productModifierGroup.modifierGroupId),
                eq(modifierGroup.tenantId, params.tenantId),
                eq(modifierGroup.isActive, true),
              ),
            )
            .where(inArray(productModifierGroup.productId, productIds))
            .orderBy(asc(productModifierGroup.position), asc(modifierGroup.position))
        : [];

    const activeGroupIds = [...new Set(links.map((l) => l.group.id))];
    const modifierRows =
      activeGroupIds.length > 0
        ? await tx
            .select()
            .from(modifier)
            .where(
              and(
                eq(modifier.tenantId, params.tenantId),
                inArray(modifier.modifierGroupId, activeGroupIds),
              ),
            )
            .orderBy(asc(modifier.position), asc(modifier.name))
        : [];

    const groupsByProductId = new Map<string, (typeof modifierGroup.$inferSelect)[]>();
    for (const link of links) {
      const list = groupsByProductId.get(link.productId) ?? [];
      list.push(link.group);
      groupsByProductId.set(link.productId, list);
    }
    const modifierById = new Map(modifierRows.map((m) => [m.id, m]));

    const resolvedLines = params.items.map((item) => {
      const p = productById.get(item.productId)!;
      const linkedGroups = groupsByProductId.get(p.id) ?? [];
      const linkedGroupById = new Map(linkedGroups.map((g) => [g.id, g]));
      const uniqueModifierIds = [...new Set(item.modifierIds ?? [])];

      const selectedByGroup = new Map<string, (typeof modifierRows)[number][]>();
      let modifiersTotalCents = 0;
      const selectedLabels: string[] = [];

      for (const modId of uniqueModifierIds) {
        const mod = modifierById.get(modId);
        if (!mod || !linkedGroupById.has(mod.modifierGroupId)) {
          throw badRequest(`Complemento inválido para o produto "${p.name}"`);
        }
        if (!mod.isAvailable) {
          throw new HttpError(
            409,
            'PRODUCT_UNAVAILABLE',
            `O adicional "${mod.name}" de "${p.name}" está esgotado no momento.`,
          );
        }
        const list = selectedByGroup.get(mod.modifierGroupId) ?? [];
        list.push(mod);
        selectedByGroup.set(mod.modifierGroupId, list);
        modifiersTotalCents += mod.priceCents;
        selectedLabels.push(
          mod.priceCents > 0 ? `+ ${mod.name} (${formatCents(mod.priceCents)})` : `+ ${mod.name}`,
        );
      }

      for (const grp of linkedGroups) {
        const chosenCount = selectedByGroup.get(grp.id)?.length ?? 0;
        if (chosenCount < grp.minSelect) {
          throw badRequest(
            `Selecione ao menos ${grp.minSelect} opção(ões) em "${grp.name}" para "${p.name}"`,
          );
        }
        if (chosenCount > grp.maxSelect) {
          throw badRequest(
            `Selecione no máximo ${grp.maxSelect} opção(ões) em "${grp.name}" para "${p.name}"`,
          );
        }
      }

      const cleanUserNote = item.notes?.trim() || null;
      const combinedNotes =
        selectedLabels.length > 0 && cleanUserNote
          ? `${selectedLabels.join(', ')} · ${cleanUserNote}`
          : selectedLabels.length > 0
            ? selectedLabels.join(', ')
            : cleanUserNote;

      return {
        productId: p.id,
        productName: p.name,
        unitPriceCents: p.priceCents + modifiersTotalCents,
        quantity: item.quantity,
        notes: combinedNotes,
      };
    });

    const totalCents = resolvedLines.reduce(
      (sum, line) => sum + line.unitPriceCents * line.quantity,
      0,
    );

    const [seq] = await tx
      .update(tenant)
      .set({ orderSeq: sql`${tenant.orderSeq} + 1` })
      .where(eq(tenant.id, params.tenantId))
      .returning({ value: tenant.orderSeq });
    if (!seq) throw notFound('Estabelecimento não encontrado');

    const [created] = await tx
      .insert(order)
      .values({
        tenantId: params.tenantId,
        number: seq.value,
        channel: params.channel,
        customerName: params.customerName?.trim() || null,
        notes: params.notes?.trim() || null,
        totalCents,
      })
      .returning({ id: order.id });
    if (!created) throw new Error('Falha ao criar pedido');

    await tx.insert(orderItem).values(
      resolvedLines.map((l) => ({
        orderId: created.id,
        productId: l.productId,
        productName: l.productName,
        unitPriceCents: l.unitPriceCents,
        quantity: l.quantity,
        notes: l.notes,
      })),
    );

    if (params.touchTerminalId) {
      await tx
        .update(terminal)
        .set({ lastSeenAt: new Date() })
        .where(eq(terminal.id, params.touchTerminalId));
    }

    const result = await loadOrder(tx, params.tenantId, created.id);
    if (!result) throw new Error('Pedido criado não encontrado');
    return result;
  });
}

export async function transitionOrderStatus(
  db: Database,
  params: {
    tenantId: string;
    orderId: string;
    nextStatus: OrderStatus;
    touchTerminalId?: string;
  },
): Promise<OrderDTO> {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({ status: order.status })
      .from(order)
      .where(and(eq(order.id, params.orderId), eq(order.tenantId, params.tenantId)))
      .for('update');
    if (!current) throw notFound('Pedido não encontrado');

    if (!canTransitionOrder(current.status, params.nextStatus)) {
      throw conflict(
        `Transição inválida: ${ORDER_STATUS_LABELS[current.status]} → ${ORDER_STATUS_LABELS[params.nextStatus]}`,
      );
    }

    await tx
      .update(order)
      .set({ status: params.nextStatus })
      .where(and(eq(order.id, params.orderId), eq(order.tenantId, params.tenantId)));

    if (params.touchTerminalId) {
      await tx
        .update(terminal)
        .set({ lastSeenAt: new Date() })
        .where(eq(terminal.id, params.touchTerminalId));
    }

    const result = await loadOrder(tx, params.tenantId, params.orderId);
    if (!result) throw notFound('Pedido não encontrado');
    return result;
  });
}

export const OrderService = {
  loadOrder,
  createTenantOrder,
  transitionOrderStatus,
};
