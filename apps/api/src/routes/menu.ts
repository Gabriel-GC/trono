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
  station,
  type DbOrTx,
} from '@trono/database';
import {
  createCategorySchema,
  createModifierGroupSchema,
  createModifierSchema,
  createProductSchema,
  createStationSchema,
  idSchema,
  setProductModifierGroupsSchema,
  tenantRoom,
  toggleProductAvailabilitySchema,
  updateCategorySchema,
  updateModifierGroupSchema,
  updateModifierSchema,
  updateProductSchema,
  updateStationSchema,
  type CategoryDTO,
  type ModifierDTO,
  type ModifierGroupDTO,
  type ProductDTO,
  type StationDTO,
} from '@trono/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { badRequest, conflict, notFound } from '../errors.js';
import { requireTenant } from '../guards.js';
import {
  toCategoryDTO,
  toModifierDTO,
  toModifierGroupDTO,
  toProductDTO,
  toStationDTO,
} from '../mappers.js';
import { emitTerminalsChanged } from '../realtime.js';

const paramsSchema = z.object({ id: idSchema });
const listProductsQuerySchema = z.object({ categoryId: idSchema.optional() });

export function registerMenuRoutes(app: FastifyInstance, ctx: AppContext) {
  const notifyMenuChanged = (tenantId: string) => ctx.io.to(tenantRoom(tenantId)).emit('menu:changed');

  const assertCategoryInTenant = async (db: DbOrTx, tenantId: string, categoryId: string) => {
    const [c] = await db
      .select({ id: category.id })
      .from(category)
      .where(and(eq(category.id, categoryId), eq(category.tenantId, tenantId)))
      .limit(1);
    if (!c) throw badRequest('Categoria inválida para este estabelecimento');
  };

  const assertStationInTenant = async (db: DbOrTx, tenantId: string, stationId: string) => {
    const [s] = await db
      .select({ id: station.id })
      .from(station)
      .where(and(eq(station.id, stationId), eq(station.tenantId, tenantId)))
      .limit(1);
    if (!s) throw badRequest('Praça da cozinha inválida para este estabelecimento');
  };

  const syncProductModifierGroups = async (
    db: DbOrTx,
    tenantId: string,
    productId: string,
    groupIds: string[],
  ): Promise<string[]> => {
    const uniqueIds = [...new Set(groupIds)];
    if (uniqueIds.length > 0) {
      const validGroups = await db
        .select({ id: modifierGroup.id })
        .from(modifierGroup)
        .where(and(eq(modifierGroup.tenantId, tenantId), inArray(modifierGroup.id, uniqueIds)));
      if (validGroups.length !== uniqueIds.length) {
        throw badRequest('Um ou mais grupos de complementos não pertencem a este estabelecimento');
      }
    }

    await db.delete(productModifierGroup).where(eq(productModifierGroup.productId, productId));
    if (uniqueIds.length > 0) {
      await db.insert(productModifierGroup).values(
        uniqueIds.map((modifierGroupId, index) => ({
          productId,
          modifierGroupId,
          position: index,
        })),
      );
    }
    return uniqueIds;
  };

  const loadModifierGroupIdsByProduct = async (
    db: DbOrTx,
    productIds: string[],
  ): Promise<Map<string, string[]>> => {
    const map = new Map<string, string[]>();
    if (productIds.length === 0) return map;

    const links = await db
      .select()
      .from(productModifierGroup)
      .where(inArray(productModifierGroup.productId, productIds))
      .orderBy(asc(productModifierGroup.position));

    for (const link of links) {
      const list = map.get(link.productId) ?? [];
      list.push(link.modifierGroupId);
      map.set(link.productId, list);
    }
    return map;
  };

  // --- Praças da Cozinha (Stations) ------------------------------------------
  app.get('/stations', async (request): Promise<StationDTO[]> => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:read');
    const rows = await ctx.db
      .select()
      .from(station)
      .where(eq(station.tenantId, tenantId))
      .orderBy(asc(station.position), asc(station.name));
    return rows.map(toStationDTO);
  });

  app.post('/stations', async (request, reply): Promise<StationDTO> => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:manage');
    const input = createStationSchema.parse(request.body);
    const [s] = await ctx.db
      .insert(station)
      .values({ tenantId, name: input.name, position: input.position, isActive: true })
      .returning();
    if (!s) throw new Error('Falha ao criar praça');
    notifyMenuChanged(tenantId);
    emitTerminalsChanged(ctx.io, tenantId);
    return reply.status(201).send(toStationDTO(s));
  });

  app.patch('/stations/:id', async (request): Promise<StationDTO> => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:manage');
    const { id } = paramsSchema.parse(request.params);
    const input = updateStationSchema.parse(request.body);

    const [s] = await ctx.db
      .update(station)
      .set(input)
      .where(and(eq(station.id, id), eq(station.tenantId, tenantId)))
      .returning();
    if (!s) throw notFound('Praça não encontrada');

    notifyMenuChanged(tenantId);
    emitTerminalsChanged(ctx.io, tenantId);
    return toStationDTO(s);
  });

  app.delete('/stations/:id', async (request, reply) => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:manage');
    const { id } = paramsSchema.parse(request.params);

    const [deleted] = await ctx.db
      .delete(station)
      .where(and(eq(station.id, id), eq(station.tenantId, tenantId)))
      .returning({ id: station.id });
    if (!deleted) throw notFound('Praça não encontrada');

    notifyMenuChanged(tenantId);
    emitTerminalsChanged(ctx.io, tenantId);
    return reply.status(204).send();
  });

  // --- Categorias ------------------------------------------------------------
  app.get('/categories', async (request): Promise<CategoryDTO[]> => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:read');
    const rows = await ctx.db
      .select()
      .from(category)
      .where(eq(category.tenantId, tenantId))
      .orderBy(asc(category.position), asc(category.name));
    return rows.map(toCategoryDTO);
  });

  app.post('/categories', async (request, reply): Promise<CategoryDTO> => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:manage');
    const input = createCategorySchema.parse(request.body);
    if (input.stationId) await assertStationInTenant(ctx.db, tenantId, input.stationId);

    const [c] = await ctx.db
      .insert(category)
      .values({
        tenantId,
        name: input.name,
        stationId: input.stationId ?? null,
        position: input.position,
        isActive: input.isActive,
      })
      .returning();
    if (!c) throw new Error('Falha ao criar categoria');
    notifyMenuChanged(tenantId);
    return reply.status(201).send(toCategoryDTO(c));
  });

  app.patch('/categories/:id', async (request): Promise<CategoryDTO> => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:manage');
    const { id } = paramsSchema.parse(request.params);
    const { stationId, ...rest } = updateCategorySchema.parse(request.body);
    if (stationId) await assertStationInTenant(ctx.db, tenantId, stationId);

    const [c] = await ctx.db
      .update(category)
      .set({
        ...rest,
        ...(stationId !== undefined ? { stationId } : {}),
      })
      .where(and(eq(category.id, id), eq(category.tenantId, tenantId)))
      .returning();
    if (!c) throw notFound('Categoria não encontrada');
    notifyMenuChanged(tenantId);
    return toCategoryDTO(c);
  });

  app.delete('/categories/:id', async (request, reply) => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:manage');
    const { id } = paramsSchema.parse(request.params);

    const [hasProduct] = await ctx.db
      .select({ id: product.id })
      .from(product)
      .where(and(eq(product.tenantId, tenantId), eq(product.categoryId, id)))
      .limit(1);
    if (hasProduct) throw conflict('Remova ou mova os produtos desta categoria antes de excluí-la');

    const [deleted] = await ctx.db
      .delete(category)
      .where(and(eq(category.id, id), eq(category.tenantId, tenantId)))
      .returning({ id: category.id });
    if (!deleted) throw notFound('Categoria não encontrada');
    notifyMenuChanged(tenantId);
    return reply.status(204).send();
  });

  // --- Produtos --------------------------------------------------------------
  app.get('/products', async (request): Promise<ProductDTO[]> => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:read');
    const { categoryId } = listProductsQuerySchema.parse(request.query);
    const rows = await ctx.db
      .select()
      .from(product)
      .where(
        categoryId
          ? and(eq(product.tenantId, tenantId), eq(product.categoryId, categoryId))
          : eq(product.tenantId, tenantId),
      )
      .orderBy(asc(product.position), asc(product.name));

    const linksByProduct = await loadModifierGroupIdsByProduct(
      ctx.db,
      rows.map((r) => r.id),
    );

    return rows.map((p) => toProductDTO(p, linksByProduct.get(p.id) ?? []));
  });

  app.post('/products', async (request, reply): Promise<ProductDTO> => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:manage');
    const { modifierGroupIds, stationId, description, ...rest } = createProductSchema.parse(request.body);

    const dto = await ctx.db.transaction(async (tx) => {
      await assertCategoryInTenant(tx, tenantId, rest.categoryId);
      if (stationId) await assertStationInTenant(tx, tenantId, stationId);

      const [p] = await tx
        .insert(product)
        .values({
          ...rest,
          tenantId,
          stationId: stationId ?? null,
          description: description ?? null,
        })
        .returning();
      if (!p) throw new Error('Falha ao criar produto');

      const linkedGroupIds =
        modifierGroupIds && modifierGroupIds.length > 0
          ? await syncProductModifierGroups(tx, tenantId, p.id, modifierGroupIds)
          : [];

      return toProductDTO(p, linkedGroupIds);
    });

    notifyMenuChanged(tenantId);
    return reply.status(201).send(dto);
  });

  /** Switch rápido "Disponível / Esgotado" acessível também para CLIENT_STAFF. */
  app.patch('/products/:id/availability', async (request): Promise<ProductDTO> => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:toggle-availability');
    const { id } = paramsSchema.parse(request.params);
    const { isAvailable } = toggleProductAvailabilitySchema.parse(request.body);

    const [p] = await ctx.db
      .update(product)
      .set({ isAvailable })
      .where(and(eq(product.id, id), eq(product.tenantId, tenantId)))
      .returning();
    if (!p) throw notFound('Produto não encontrado');

    const linksByProduct = await loadModifierGroupIdsByProduct(ctx.db, [p.id]);
    notifyMenuChanged(tenantId);
    return toProductDTO(p, linksByProduct.get(p.id) ?? []);
  });

  app.patch('/products/:id', async (request): Promise<ProductDTO> => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:manage');
    const { id } = paramsSchema.parse(request.params);
    const { description, stationId, modifierGroupIds, ...rest } = updateProductSchema.parse(request.body);

    const dto = await ctx.db.transaction(async (tx) => {
      if (rest.categoryId) await assertCategoryInTenant(tx, tenantId, rest.categoryId);
      if (stationId) await assertStationInTenant(tx, tenantId, stationId);

      const patch: Partial<typeof product.$inferInsert> = {
        ...rest,
        ...(description !== undefined ? { description } : {}),
        ...(stationId !== undefined ? { stationId } : {}),
      };

      const [p] =
        Object.keys(patch).length > 0
          ? await tx
              .update(product)
              .set(patch)
              .where(and(eq(product.id, id), eq(product.tenantId, tenantId)))
              .returning()
          : await tx
              .select()
              .from(product)
              .where(and(eq(product.id, id), eq(product.tenantId, tenantId)))
              .limit(1);

      if (!p) throw notFound('Produto não encontrado');

      let linkedGroupIds: string[];
      if (modifierGroupIds !== undefined) {
        linkedGroupIds = await syncProductModifierGroups(tx, tenantId, p.id, modifierGroupIds);
      } else {
        const current = await loadModifierGroupIdsByProduct(tx, [p.id]);
        linkedGroupIds = current.get(p.id) ?? [];
      }

      return toProductDTO(p, linkedGroupIds);
    });

    notifyMenuChanged(tenantId);
    return dto;
  });

  app.put('/products/:id/modifier-groups', async (request): Promise<ProductDTO> => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:manage');
    const { id } = paramsSchema.parse(request.params);
    const { modifierGroupIds } = setProductModifierGroupsSchema.parse(request.body);

    const dto = await ctx.db.transaction(async (tx) => {
      const [p] = await tx
        .select()
        .from(product)
        .where(and(eq(product.id, id), eq(product.tenantId, tenantId)))
        .limit(1);
      if (!p) throw notFound('Produto não encontrado');

      const linkedGroupIds = await syncProductModifierGroups(tx, tenantId, p.id, modifierGroupIds);
      return toProductDTO(p, linkedGroupIds);
    });

    notifyMenuChanged(tenantId);
    return dto;
  });

  app.delete('/products/:id', async (request, reply) => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:manage');
    const { id } = paramsSchema.parse(request.params);
    const [deleted] = await ctx.db
      .delete(product)
      .where(and(eq(product.id, id), eq(product.tenantId, tenantId)))
      .returning({ id: product.id });
    if (!deleted) throw notFound('Produto não encontrado');
    notifyMenuChanged(tenantId);
    return reply.status(204).send();
  });

  // --- Grupos de Complementos & Adicionais -----------------------------------
  app.get('/modifier-groups', async (request): Promise<ModifierGroupDTO[]> => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:read');
    const [groups, mods] = await Promise.all([
      ctx.db
        .select()
        .from(modifierGroup)
        .where(eq(modifierGroup.tenantId, tenantId))
        .orderBy(asc(modifierGroup.position), asc(modifierGroup.name)),
      ctx.db
        .select()
        .from(modifier)
        .where(eq(modifier.tenantId, tenantId))
        .orderBy(asc(modifier.position), asc(modifier.name)),
    ]);

    const modsByGroup = new Map<string, (typeof mods)[number][]>();
    for (const m of mods) {
      const list = modsByGroup.get(m.modifierGroupId) ?? [];
      list.push(m);
      modsByGroup.set(m.modifierGroupId, list);
    }

    return groups.map((g) => toModifierGroupDTO(g, modsByGroup.get(g.id) ?? []));
  });

  app.post('/modifier-groups', async (request, reply): Promise<ModifierGroupDTO> => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:manage');
    const input = createModifierGroupSchema.parse(request.body);

    const [g] = await ctx.db
      .insert(modifierGroup)
      .values({
        tenantId,
        name: input.name,
        minSelect: input.minSelect,
        maxSelect: input.maxSelect,
        isActive: input.isActive,
        position: input.position,
      })
      .returning();
    if (!g) throw new Error('Falha ao criar grupo de complementos');

    notifyMenuChanged(tenantId);
    return reply.status(201).send(toModifierGroupDTO(g, []));
  });

  app.patch('/modifier-groups/:id', async (request): Promise<ModifierGroupDTO> => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:manage');
    const { id } = paramsSchema.parse(request.params);
    const input = updateModifierGroupSchema.parse(request.body);

    const [current] = await ctx.db
      .select()
      .from(modifierGroup)
      .where(and(eq(modifierGroup.id, id), eq(modifierGroup.tenantId, tenantId)))
      .limit(1);
    if (!current) throw notFound('Grupo de complementos não encontrado');

    const nextMin = input.minSelect ?? current.minSelect;
    const nextMax = input.maxSelect ?? current.maxSelect;
    if (nextMax < nextMin) {
      throw badRequest('O máximo de escolhas deve ser maior ou igual ao mínimo');
    }

    const [g] = await ctx.db
      .update(modifierGroup)
      .set(input)
      .where(and(eq(modifierGroup.id, id), eq(modifierGroup.tenantId, tenantId)))
      .returning();
    if (!g) throw notFound('Grupo de complementos não encontrado');

    const mods = await ctx.db
      .select()
      .from(modifier)
      .where(and(eq(modifier.tenantId, tenantId), eq(modifier.modifierGroupId, g.id)))
      .orderBy(asc(modifier.position), asc(modifier.name));

    notifyMenuChanged(tenantId);
    return toModifierGroupDTO(g, mods);
  });

  app.delete('/modifier-groups/:id', async (request, reply) => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:manage');
    const { id } = paramsSchema.parse(request.params);

    const [deleted] = await ctx.db
      .delete(modifierGroup)
      .where(and(eq(modifierGroup.id, id), eq(modifierGroup.tenantId, tenantId)))
      .returning({ id: modifierGroup.id });
    if (!deleted) throw notFound('Grupo de complementos não encontrado');

    notifyMenuChanged(tenantId);
    return reply.status(204).send();
  });

  app.post('/modifier-groups/:id/modifiers', async (request, reply): Promise<ModifierDTO> => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:manage');
    const { id: groupId } = paramsSchema.parse(request.params);
    const input = createModifierSchema.parse(request.body);

    const [g] = await ctx.db
      .select({ id: modifierGroup.id })
      .from(modifierGroup)
      .where(and(eq(modifierGroup.id, groupId), eq(modifierGroup.tenantId, tenantId)))
      .limit(1);
    if (!g) throw notFound('Grupo de complementos não encontrado');

    const [m] = await ctx.db
      .insert(modifier)
      .values({
        tenantId,
        modifierGroupId: groupId,
        name: input.name,
        priceCents: input.priceCents,
        isAvailable: input.isAvailable,
        position: input.position,
      })
      .returning();
    if (!m) throw new Error('Falha ao criar opção de complemento');

    notifyMenuChanged(tenantId);
    return reply.status(201).send(toModifierDTO(m));
  });

  app.patch('/modifiers/:id', async (request): Promise<ModifierDTO> => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:toggle-availability');
    const { id } = paramsSchema.parse(request.params);
    const input = updateModifierSchema.parse(request.body);

    // CLIENT_STAFF pode apenas pausar/liberar disponibilidade; alterar nome/preço exige menu:manage
    if (input.name !== undefined || input.priceCents !== undefined || input.position !== undefined) {
      await requireTenant(ctx, request, 'menu:manage');
    }

    const [m] = await ctx.db
      .update(modifier)
      .set(input)
      .where(and(eq(modifier.id, id), eq(modifier.tenantId, tenantId)))
      .returning();
    if (!m) throw notFound('Opção de complemento não encontrada');

    notifyMenuChanged(tenantId);
    return toModifierDTO(m);
  });

  app.delete('/modifiers/:id', async (request, reply) => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:manage');
    const { id } = paramsSchema.parse(request.params);

    const [deleted] = await ctx.db
      .delete(modifier)
      .where(and(eq(modifier.id, id), eq(modifier.tenantId, tenantId)))
      .returning({ id: modifier.id });
    if (!deleted) throw notFound('Opção de complemento não encontrada');

    notifyMenuChanged(tenantId);
    return reply.status(204).send();
  });
}
