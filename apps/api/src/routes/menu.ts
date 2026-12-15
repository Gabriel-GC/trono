import { and, asc, category, eq, product } from '@trono/database';
import {
  createCategorySchema,
  createProductSchema,
  idSchema,
  tenantRoom,
  updateCategorySchema,
  updateProductSchema,
  type CategoryDTO,
  type ProductDTO,
} from '@trono/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { badRequest, conflict, notFound } from '../errors.js';
import { requireTenant } from '../guards.js';
import { toCategoryDTO, toProductDTO } from '../mappers.js';

const paramsSchema = z.object({ id: idSchema });
const listProductsQuerySchema = z.object({ categoryId: idSchema.optional() });

export function registerMenuRoutes(app: FastifyInstance, ctx: AppContext) {
  const notifyMenuChanged = (tenantId: string) => ctx.io.to(tenantRoom(tenantId)).emit('menu:changed');

  const assertCategoryInTenant = async (tenantId: string, categoryId: string) => {
    const [c] = await ctx.db
      .select({ id: category.id })
      .from(category)
      .where(and(eq(category.id, categoryId), eq(category.tenantId, tenantId)));
    if (!c) throw badRequest('Categoria inválida para este estabelecimento');
  };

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

  app.post('/categories', async (request, reply) => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:manage');
    const input = createCategorySchema.parse(request.body);
    const [c] = await ctx.db
      .insert(category)
      .values({ ...input, tenantId })
      .returning();
    if (!c) throw new Error('Falha ao criar categoria');
    notifyMenuChanged(tenantId);
    return reply.status(201).send(toCategoryDTO(c));
  });

  app.patch('/categories/:id', async (request): Promise<CategoryDTO> => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:manage');
    const { id } = paramsSchema.parse(request.params);
    const input = updateCategorySchema.parse(request.body);
    const [c] = await ctx.db
      .update(category)
      .set(input)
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
    return rows.map(toProductDTO);
  });

  app.post('/products', async (request, reply) => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:manage');
    const input = createProductSchema.parse(request.body);
    await assertCategoryInTenant(tenantId, input.categoryId);
    const [p] = await ctx.db
      .insert(product)
      .values({ ...input, description: input.description ?? null, tenantId })
      .returning();
    if (!p) throw new Error('Falha ao criar produto');
    notifyMenuChanged(tenantId);
    return reply.status(201).send(toProductDTO(p));
  });

  app.patch('/products/:id', async (request): Promise<ProductDTO> => {
    const { tenantId } = await requireTenant(ctx, request, 'menu:manage');
    const { id } = paramsSchema.parse(request.params);
    const { description, ...rest } = updateProductSchema.parse(request.body);
    if (rest.categoryId) await assertCategoryInTenant(tenantId, rest.categoryId);

    const [p] = await ctx.db
      .update(product)
      .set({ ...rest, ...(description !== undefined ? { description } : {}) })
      .where(and(eq(product.id, id), eq(product.tenantId, tenantId)))
      .returning();
    if (!p) throw notFound('Produto não encontrado');
    notifyMenuChanged(tenantId);
    return toProductDTO(p);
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
}
