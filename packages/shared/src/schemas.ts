import { z } from 'zod';
import { ORDER_CHANNELS, ORDER_STATUSES, ROLES } from './enums.js';

/**
 * Schemas Zod de ENTRADA (payloads aceitos pela API).
 * Usados na validação do servidor e nos formulários do dashboard.
 */

export const idSchema = z.uuid();
export const slugSchema = z
  .string()
  .trim()
  .min(3)
  .max(48)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use apenas letras minúsculas, números e hífens');

/** Preço em centavos (inteiro, >= 0, até R$ 100.000,00). */
export const priceCentsSchema = z.number().int().min(0).max(10_000_000);

// --- Tenant ------------------------------------------------------------------
export const createTenantSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: slugSchema,
});
export type CreateTenantInput = z.infer<typeof createTenantSchema>;

export const updateTenantSchema = createTenantSchema.partial();
export type UpdateTenantInput = z.infer<typeof updateTenantSchema>;

// --- Membros -----------------------------------------------------------------
export const roleSchema = z.enum(ROLES);

export const addMemberSchema = z.object({
  email: z.email().trim().toLowerCase(),
  role: roleSchema,
});
export type AddMemberInput = z.infer<typeof addMemberSchema>;

export const updateMemberSchema = z.object({ role: roleSchema });
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;

// --- Categorias --------------------------------------------------------------
export const createCategorySchema = z.object({
  name: z.string().trim().min(1).max(80),
  position: z.number().int().min(0).max(10_000).default(0),
  isActive: z.boolean().default(true),
});
export type CreateCategoryInput = z.input<typeof createCategorySchema>;

export const updateCategorySchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  position: z.number().int().min(0).max(10_000).optional(),
  isActive: z.boolean().optional(),
});
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

// --- Produtos ----------------------------------------------------------------
export const createProductSchema = z.object({
  categoryId: idSchema,
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).nullish(),
  priceCents: priceCentsSchema,
  isAvailable: z.boolean().default(true),
  position: z.number().int().min(0).max(10_000).default(0),
});
export type CreateProductInput = z.input<typeof createProductSchema>;

export const updateProductSchema = z.object({
  categoryId: idSchema.optional(),
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(500).nullish(),
  priceCents: priceCentsSchema.optional(),
  isAvailable: z.boolean().optional(),
  position: z.number().int().min(0).max(10_000).optional(),
});
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

// --- Pedidos -----------------------------------------------------------------
export const orderStatusSchema = z.enum(ORDER_STATUSES);
export const orderChannelSchema = z.enum(ORDER_CHANNELS);

export const createOrderSchema = z.object({
  channel: orderChannelSchema.default('COUNTER'),
  customerName: z.string().trim().max(80).nullish(),
  notes: z.string().trim().max(500).nullish(),
  items: z
    .array(
      z.object({
        productId: idSchema,
        quantity: z.number().int().min(1).max(99),
        notes: z.string().trim().max(200).nullish(),
      }),
    )
    .min(1, 'O pedido precisa de ao menos 1 item')
    .max(100),
});
export type CreateOrderInput = z.input<typeof createOrderSchema>;

export const updateOrderStatusSchema = z.object({ status: orderStatusSchema });
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;

export const listOrdersQuerySchema = z.object({
  /** Lista separada por vírgula, ex.: "PENDING,PREPARING". */
  status: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(',').filter(Boolean) : undefined))
    .pipe(z.array(orderStatusSchema).optional()),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;
