/**
 * Seed de desenvolvimento do TRONO.
 *
 * Cria (de forma idempotente — apaga e recria os dados de demonstração):
 * - 1 tenant: "Padaria Demo" (slug `padaria-demo`)
 * - 3 usuários (um por papel), todos com a senha `SEED_PASSWORD` (padrão: trono123)
 * - categorias, produtos e alguns pedidos em status variados
 *
 * Uso: `npm run db:seed` (na raiz). Requer o schema aplicado (`npm run db:push`).
 */
import { randomUUID } from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type { OrderStatus, Role } from '@trono/shared';
import { createDb } from './client.js';
import { loadRootEnv } from './env.js';
import { account, category, membership, order, orderItem, product, tenant, user } from './schema/index.js';

loadRootEnv();

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error('DATABASE_URL não definida.');
const PASSWORD = process.env.SEED_PASSWORD ?? 'trono123';

const DEMO_TENANT = { name: 'Padaria Demo', slug: 'padaria-demo' };

const DEMO_USERS: { name: string; email: string; role: Role }[] = [
  { name: 'Dona Maria (Proprietária)', email: 'owner@trono.dev', role: 'OWNER' },
  { name: 'Carlos (Gerente)', email: 'manager@trono.dev', role: 'MANAGER' },
  { name: 'Ana (Cozinha)', email: 'kitchen@trono.dev', role: 'KITCHEN' },
];

const MENU: { category: string; products: { name: string; description?: string; priceCents: number }[] }[] = [
  {
    category: 'Pães',
    products: [
      { name: 'Pão francês (un.)', priceCents: 90 },
      { name: 'Pão de queijo (un.)', description: 'Receita mineira', priceCents: 450 },
      { name: 'Croissant', description: 'Manteiga', priceCents: 900 },
    ],
  },
  {
    category: 'Lanches',
    products: [
      { name: 'Misto quente', priceCents: 1200 },
      { name: 'X-Burguer', description: 'Pão, hambúrguer 150g, queijo', priceCents: 2490 },
      { name: 'Bauru', priceCents: 1890 },
    ],
  },
  {
    category: 'Bebidas',
    products: [
      { name: 'Café expresso', priceCents: 600 },
      { name: 'Cappuccino', priceCents: 1100 },
      { name: 'Suco de laranja 300ml', priceCents: 950 },
    ],
  },
];

async function main() {
  const { db, close } = createDb(DATABASE_URL!, { max: 1 });
  try {
    const passwordHash = await hashPassword(PASSWORD);

    await db.transaction(async (tx) => {
      // 1) Limpeza idempotente (cascade remove membership/menu/pedidos/sessões).
      await tx.delete(tenant).where(eq(tenant.slug, DEMO_TENANT.slug));
      await tx.delete(user).where(
        inArray(
          user.email,
          DEMO_USERS.map((u) => u.email),
        ),
      );

      // 2) Tenant
      const [t] = await tx.insert(tenant).values(DEMO_TENANT).returning();
      if (!t) throw new Error('Falha ao criar tenant');

      // 3) Usuários + credenciais (formato do Better Auth: provider "credential")
      for (const u of DEMO_USERS) {
        const id = randomUUID();
        await tx.insert(user).values({ id, name: u.name, email: u.email, emailVerified: true });
        await tx.insert(account).values({
          id: randomUUID(),
          accountId: id,
          providerId: 'credential',
          userId: id,
          password: passwordHash,
        });
        await tx.insert(membership).values({ tenantId: t.id, userId: id, role: u.role });
      }

      // 4) Cardápio
      const products: { id: string; name: string; priceCents: number }[] = [];
      for (const [ci, c] of MENU.entries()) {
        const [cat] = await tx.insert(category).values({ tenantId: t.id, name: c.category, position: ci }).returning();
        if (!cat) throw new Error('Falha ao criar categoria');
        const inserted = await tx
          .insert(product)
          .values(
            c.products.map((p, pi) => ({
              tenantId: t.id,
              categoryId: cat.id,
              name: p.name,
              description: p.description ?? null,
              priceCents: p.priceCents,
              position: pi,
            })),
          )
          .returning({ id: product.id, name: product.name, priceCents: product.priceCents });
        products.push(...inserted);
      }

      // 5) Pedidos de exemplo
      const pick = (name: string) => {
        const p = products.find((x) => x.name === name);
        if (!p) throw new Error(`Produto não encontrado: ${name}`);
        return p;
      };
      const demoOrders: { status: OrderStatus; customerName: string; items: [string, number][] }[] = [
        { status: 'PENDING', customerName: 'João', items: [['X-Burguer', 1], ['Suco de laranja 300ml', 1]] },
        { status: 'PENDING', customerName: 'Beatriz', items: [['Pão de queijo (un.)', 4], ['Café expresso', 2]] },
        { status: 'PREPARING', customerName: 'Rafael', items: [['Misto quente', 2], ['Cappuccino', 1]] },
        { status: 'READY', customerName: 'Lúcia', items: [['Croissant', 1], ['Cappuccino', 1]] },
        { status: 'DELIVERED', customerName: 'Pedro', items: [['Pão francês (un.)', 10]] },
      ];

      for (const o of demoOrders) {
        const lines = o.items.map(([name, quantity]) => ({ p: pick(name), quantity }));
        const totalCents = lines.reduce((sum, l) => sum + l.p.priceCents * l.quantity, 0);
        const [seq] = await tx
          .update(tenant)
          .set({ orderSeq: sql`${tenant.orderSeq} + 1` })
          .where(eq(tenant.id, t.id))
          .returning({ value: tenant.orderSeq });
        if (!seq) throw new Error('Falha ao gerar número do pedido');
        const [created] = await tx
          .insert(order)
          .values({
            tenantId: t.id,
            number: seq.value,
            status: o.status,
            channel: 'COUNTER',
            customerName: o.customerName,
            totalCents,
          })
          .returning({ id: order.id });
        if (!created) throw new Error('Falha ao criar pedido');
        await tx.insert(orderItem).values(
          lines.map((l) => ({
            orderId: created.id,
            productId: l.p.id,
            productName: l.p.name,
            unitPriceCents: l.p.priceCents,
            quantity: l.quantity,
          })),
        );
      }
    });

    console.log('✔ Seed concluído.');
    console.log(`  Tenant: ${DEMO_TENANT.name} (${DEMO_TENANT.slug})`);
    for (const u of DEMO_USERS) console.log(`  ${u.role.padEnd(8)} ${u.email} / ${PASSWORD}`);
  } finally {
    await close();
  }
}

main().catch((err: unknown) => {
  console.error('✖ Seed falhou:', err);
  process.exit(1);
});
