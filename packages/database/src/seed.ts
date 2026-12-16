/**
 * Seed 100% idempotente da plataforma SaaS TRONO (Marco 1).
 *
 * Pode ser executado múltiplas vezes seguidas sem duplicar registros (usa upserts
 * determinísticos por chaves naturais: `slug`, `email`, `sectionKey`, `accessCode`).
 *
 * Popula:
 * - 3 Planos SaaS (`basico`, `profissional`, `enterprise`)
 * - 5 Seções estruturadas do CMS (`hero`, `about`, `features`, `contact`, `footer`)
 * - 2 Usuários internos da plataforma TRONO (`owner@trono.com.br`, `suporte@trono.com.br`)
 * - 1 Estabelecimento Demo (`padaria-demo`, vinculado ao plano Básico, kioskExitPin `1234`)
 * - Usuários do estabelecimento Demo (`admin@demo.com` / `Admin@123` como `CLIENT_OWNER`)
 * - Praças (`Chapa`, `Bebidas`, `Padaria`), cardápio, pedidos iniciais e 3 terminais:
 *   `DEMO-T01`, `DEMO-T02` (CONSUMER) e `DEMO-K01` (KDS vinculado à praça `Chapa`).
 */
import { randomUUID } from 'node:crypto';
import {
  parseSiteSectionContent,
  type BillingCycle,
  type OrderStatus,
  type PlatformRole,
  type SiteContentMap,
  type SiteSectionKey,
  type TenantRole,
  type TerminalType,
  type UserScope,
} from '@trono/shared';
import { hashPassword } from 'better-auth/crypto';
import { and, count, eq, inArray, sql } from 'drizzle-orm';
import { createDb, type Transaction } from './client.js';
import { loadRootEnv } from './env.js';
import {
  account,
  category,
  membership,
  modifier,
  modifierGroup,
  order,
  orderItem,
  plan,
  product,
  productModifierGroup,
  siteContent,
  station,
  tenant,
  terminal,
  user,
} from './schema/index.js';

loadRootEnv();

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error('DATABASE_URL não definida.');

const PLANS_SEED: {
  name: string;
  slug: string;
  description: string;
  priceCents: number;
  billingCycle: BillingCycle;
  maxDashboardUsers: number;
  maxConsumerScreens: number;
  maxKdsScreens: number;
  isFeatured: boolean;
  sortOrder: number;
  featuresJson: string[];
}[] = [
  {
    name: 'Básico',
    slug: 'basico',
    description: 'Ideal para lanchonetes, cafeterias e padarias iniciando no autoatendimento.',
    priceCents: 14990,
    billingCycle: 'MONTHLY',
    maxDashboardUsers: 2,
    maxConsumerScreens: 5,
    maxKdsScreens: 1,
    isFeatured: false,
    sortOrder: 1,
    featuresJson: [
      'Até 5 telas de Totem / Autoatendimento',
      '1 tela de Cozinha (KDS) em tempo real',
      'Até 2 usuários no painel administrativo',
      'Gestão completa de cardápio e pedidos',
      'Suporte comercial em horário útil',
    ],
  },
  {
    name: 'Profissional',
    slug: 'profissional',
    description: 'Para operações em crescimento com múltiplas praças de preparo e maior fluxo.',
    priceCents: 29990,
    billingCycle: 'MONTHLY',
    maxDashboardUsers: 5,
    maxConsumerScreens: 15,
    maxKdsScreens: 3,
    isFeatured: true,
    sortOrder: 2,
    featuresJson: [
      'Até 15 telas de Totem / Autoatendimento',
      'Até 3 telas de Cozinha (KDS) por praça',
      'Até 5 usuários no painel administrativo',
      'Trava de sessão única e PIN de saída Kiosk',
      'Importação rápida de cardápio e suporte prioritário',
    ],
  },
  {
    name: 'Enterprise',
    slug: 'enterprise',
    description: 'Alta capacidade para grandes operações, praças completas e alto volume diário.',
    priceCents: 59990,
    billingCycle: 'MONTHLY',
    maxDashboardUsers: 15,
    maxConsumerScreens: 40,
    maxKdsScreens: 10,
    isFeatured: false,
    sortOrder: 3,
    featuresJson: [
      'Até 40 telas de Totem / Autoatendimento',
      'Até 10 telas de Cozinha (KDS) simultâneas',
      'Até 15 usuários no painel administrativo',
      'Auditoria avançada e limites personalizáveis',
      'Onboarding assistido pela equipe TRONO',
    ],
  },
];

const SITE_CONTENT_SEED: SiteContentMap = {
  hero: {
    badge: 'TRONO — Totens de Autoatendimento',
    title: 'Zere as filas do seu restaurante e envie pedidos direto para a cozinha',
    subtitle:
      'Transforme tablets e totens em pontos de venda rápidos, aumente o ticket médio e organize sua produção com KDS em tempo real.',
    primaryCtaLabel: 'Solicitar demonstração',
    primaryCtaHref: '#contato',
    secondaryCtaLabel: 'Conhecer planos',
    secondaryCtaHref: '#planos',
    highlights: [
      'Pedidos em tempo real via WebSockets',
      'Sessão blindada por dispositivo e PIN de saída Kiosk',
      'Pronto para restaurantes, padarias e lanchonetes',
    ],
  },
  about: {
    title: 'Tecnologia de autoatendimento pensada para a operação real do food service',
    description:
      'A TRONO integra totem do cliente, tela de produção na cozinha (KDS) e painel gerencial em uma plataforma SaaS rápida, segura e sem complicação.',
    pillars: [
      {
        title: 'Velocidade no atendimento',
        description: 'Fluxo objetivo para o cliente montar o pedido em segundos, sem depender do caixa.',
      },
      {
        title: 'Cozinha sincronizada',
        description: 'Pedidos distribuídos por praça (chapa, forno, bebidas) com atualização instantânea.',
      },
      {
        title: 'Controle total para o dono',
        description: 'Cardápio, disponibilidade, equipe e terminais gerenciados em um único painel.',
      },
    ],
  },
  features: {
    title: 'Tudo o que sua loja precisa do pedido à entrega',
    subtitle: 'Arquitetura multi-tenant robusta com isolamento total por estabelecimento.',
    items: [
      {
        key: 'totem-kiosk',
        title: 'Modo Totem Blindado',
        description: 'Pareamento por código curto, trava de sessão única por tela e saída protegida por PIN.',
      },
      {
        key: 'kds-tempo-real',
        title: 'KDS por Praça de Cozinha',
        description: 'Cada bancada acompanha apenas seus itens com avanço rápido de preparo e entrega.',
      },
      {
        key: 'cardapio-dinamico',
        title: 'Cardápio em Tempo Real',
        description: 'Pausou um item no painel? Ele desaparece dos totens no mesmo instante.',
      },
      {
        key: 'seguranca-auditoria',
        title: 'Permissões e Auditoria',
        description: 'Papéis claros para proprietário, gerente e equipe operacional com registro de ações.',
      },
    ],
  },
  contact: {
    title: 'Leve a TRONO para o seu estabelecimento',
    subtitle: 'Fale com nosso time comercial para ativar sua conta e configurar seus terminais.',
    email: 'comercial@trono.com.br',
    phone: '(11) 4002-8922',
    whatsapp: '+55 11 99999-0000',
    address: 'São Paulo — SP, Brasil',
    businessHours: 'Segunda a Sexta, das 09h às 18h',
  },
  footer: {
    brandTagline: 'TRONO — Plataforma SaaS de Totens de Autoatendimento e KDS para Food Service.',
    copyrightText: '© 2026 TRONO Tecnologia. Todos os direitos reservados.',
    links: [
      { label: 'Funcionalidades', href: '#funcionalidades' },
      { label: 'Planos', href: '#planos' },
      { label: 'Contato', href: '#contato' },
      { label: 'Entrar no Painel', href: '/login' },
    ],
  },
};

const PLATFORM_USERS_SEED: { name: string; email: string; platformRole: PlatformRole }[] = [
  { name: 'Proprietário TRONO', email: 'owner@trono.com.br', platformRole: 'TRONO_OWNER' },
  { name: 'Suporte TRONO', email: 'suporte@trono.com.br', platformRole: 'TRONO_SUPPORT' },
];

const DEMO_TENANT_USERS_SEED: { name: string; email: string; role: TenantRole }[] = [
  { name: 'Admin Loja Demo', email: 'admin@demo.com', role: 'CLIENT_OWNER' },
  { name: 'Gerente Loja Demo', email: 'gerente@demo.com', role: 'CLIENT_MANAGER' },
];

const LEGACY_SEED_EMAILS = ['owner@trono.dev', 'manager@trono.dev', 'kitchen@trono.dev'];

const DEMO_STATIONS = ['Chapa', 'Bebidas', 'Padaria'] as const;

const MENU_SEED: {
  category: string;
  station: (typeof DEMO_STATIONS)[number];
  products: { name: string; description?: string; priceCents: number }[];
}[] = [
  {
    category: 'Pães',
    station: 'Padaria',
    products: [
      { name: 'Pão francês (un.)', priceCents: 90 },
      { name: 'Pão de queijo (un.)', description: 'Receita mineira', priceCents: 450 },
      { name: 'Croissant', description: 'Manteiga', priceCents: 900 },
    ],
  },
  {
    category: 'Lanches',
    station: 'Chapa',
    products: [
      { name: 'Misto quente', priceCents: 1200 },
      { name: 'X-Burguer', description: 'Pão, hambúrguer 150g, queijo', priceCents: 2490 },
      { name: 'Bauru', priceCents: 1890 },
    ],
  },
  {
    category: 'Bebidas',
    station: 'Bebidas',
    products: [
      { name: 'Café expresso', priceCents: 600 },
      { name: 'Cappuccino', priceCents: 1100 },
      { name: 'Suco de laranja 300ml', priceCents: 950 },
    ],
  },
];

async function upsertCredentialUser(
  tx: Transaction,
  input: {
    name: string;
    email: string;
    passwordHash: string;
    scope: UserScope;
    platformRole: PlatformRole | null;
    mustChangePassword: boolean;
  },
): Promise<string> {
  const [existing] = await tx.select({ id: user.id }).from(user).where(eq(user.email, input.email)).limit(1);
  const userId = existing?.id ?? randomUUID();

  if (existing) {
    await tx
      .update(user)
      .set({
        name: input.name,
        emailVerified: true,
        scope: input.scope,
        platformRole: input.platformRole,
        mustChangePassword: input.mustChangePassword,
        isActive: true,
      })
      .where(eq(user.id, userId));
  } else {
    await tx.insert(user).values({
      id: userId,
      name: input.name,
      email: input.email,
      emailVerified: true,
      scope: input.scope,
      platformRole: input.platformRole,
      mustChangePassword: input.mustChangePassword,
      isActive: true,
    });
  }

  const [cred] = await tx
    .select({ id: account.id })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, 'credential')))
    .limit(1);

  if (cred) {
    await tx
      .update(account)
      .set({ accountId: userId, password: input.passwordHash })
      .where(eq(account.id, cred.id));
  } else {
    await tx.insert(account).values({
      id: randomUUID(),
      accountId: userId,
      providerId: 'credential',
      userId,
      password: input.passwordHash,
    });
  }

  return userId;
}

async function main() {
  const { db, close } = createDb(DATABASE_URL!, { max: 1 });
  try {
    const [tronoPasswordHash, demoPasswordHash, kioskExitPinHash, terminalPinHash] = await Promise.all([
      hashPassword('Trono@123'),
      hashPassword('Admin@123'),
      hashPassword('1234'),
      hashPassword('1111'),
    ]);

    await db.transaction(async (tx) => {
      // Remove contas legadas do seed v0.1 (@trono.dev) caso existam, mantendo o limite do plano Básico.
      await tx.delete(user).where(inArray(user.email, LEGACY_SEED_EMAILS));

      // 1) Planos SaaS (upsert por slug)
      const planIdBySlug = new Map<string, string>();
      for (const p of PLANS_SEED) {
        const [saved] = await tx
          .insert(plan)
          .values(p)
          .onConflictDoUpdate({
            target: plan.slug,
            set: {
              name: p.name,
              description: p.description,
              priceCents: p.priceCents,
              billingCycle: p.billingCycle,
              maxDashboardUsers: p.maxDashboardUsers,
              maxConsumerScreens: p.maxConsumerScreens,
              maxKdsScreens: p.maxKdsScreens,
              featuresJson: p.featuresJson,
              isFeatured: p.isFeatured,
              isActive: true,
              sortOrder: p.sortOrder,
              updatedAt: new Date(),
            },
          })
          .returning({ id: plan.id });
        if (!saved) throw new Error(`Falha ao gravar plano ${p.slug}`);
        planIdBySlug.set(p.slug, saved.id);
      }

      // 2) Usuários internos TRONO (scope: PLATFORM)
      let ownerPlatformId: string | null = null;
      for (const u of PLATFORM_USERS_SEED) {
        const id = await upsertCredentialUser(tx, {
          name: u.name,
          email: u.email,
          passwordHash: tronoPasswordHash,
          scope: 'PLATFORM',
          platformRole: u.platformRole,
          mustChangePassword: false,
        });
        if (u.platformRole === 'TRONO_OWNER') ownerPlatformId = id;
      }

      // 3) Conteúdo CMS do site institucional (validado com Zod + upsert por sectionKey)
      for (const key of Object.keys(SITE_CONTENT_SEED) as SiteSectionKey[]) {
        const validated = parseSiteSectionContent(key, SITE_CONTENT_SEED[key]) as unknown as Record<string, unknown>;
        await tx
          .insert(siteContent)
          .values({
            sectionKey: key,
            contentJson: validated,
            updatedByUserId: ownerPlatformId,
          })
          .onConflictDoUpdate({
            target: siteContent.sectionKey,
            set: {
              contentJson: validated,
              updatedByUserId: ownerPlatformId,
              updatedAt: new Date(),
            },
          });
      }

      // 4) Estabelecimento Demo vinculado ao plano Básico
      const basicoPlanId = planIdBySlug.get('basico');
      if (!basicoPlanId) throw new Error('Plano básico não encontrado após upsert');

      const [demoTenant] = await tx
        .insert(tenant)
        .values({
          name: 'Padaria Demo',
          slug: 'padaria-demo',
          planId: basicoPlanId,
          status: 'ACTIVE',
          statusReason: null,
          document: '12.345.678/0001-90',
          contactPhone: '(11) 98888-7777',
          kioskExitPinHash,
        })
        .onConflictDoUpdate({
          target: tenant.slug,
          set: {
            name: 'Padaria Demo',
            planId: basicoPlanId,
            status: 'ACTIVE',
            statusReason: null,
            document: '12.345.678/0001-90',
            contactPhone: '(11) 98888-7777',
            kioskExitPinHash,
            updatedAt: new Date(),
          },
        })
        .returning({ id: tenant.id });
      if (!demoTenant) throw new Error('Falha ao gravar tenant demo');

      // 5) Usuários do estabelecimento Demo (admin@demo.com como CLIENT_OWNER)
      for (const u of DEMO_TENANT_USERS_SEED) {
        const userId = await upsertCredentialUser(tx, {
          name: u.name,
          email: u.email,
          passwordHash: demoPasswordHash,
          scope: 'TENANT',
          platformRole: null,
          mustChangePassword: false,
        });
        await tx
          .insert(membership)
          .values({
            tenantId: demoTenant.id,
            userId,
            role: u.role,
          })
          .onConflictDoUpdate({
            target: [membership.tenantId, membership.userId],
            set: { role: u.role, updatedAt: new Date() },
          });
      }

      // 6) Praças da cozinha (stations)
      const stationIdByName = new Map<string, string>();
      for (const [idx, stationName] of DEMO_STATIONS.entries()) {
        const [st] = await tx
          .insert(station)
          .values({
            tenantId: demoTenant.id,
            name: stationName,
            position: idx,
            isActive: true,
          })
          .onConflictDoUpdate({
            target: [station.tenantId, station.name],
            set: { position: idx, isActive: true, updatedAt: new Date() },
          })
          .returning({ id: station.id });
        if (!st) throw new Error(`Falha ao gravar praça ${stationName}`);
        stationIdByName.set(stationName, st.id);
      }

      // 7) Terminais iniciais da loja demo (2 CONSUMER + 1 KDS na praça Chapa)
      const chapaId = stationIdByName.get('Chapa');
      if (!chapaId) throw new Error('Praça Chapa não encontrada');

      const demoTerminals: {
        name: string;
        type: TerminalType;
        accessCode: string;
        tableOrLabel: string | null;
        stationId: string | null;
      }[] = [
        {
          name: 'Totem 01',
          type: 'CONSUMER',
          accessCode: 'DEMO-T01',
          tableOrLabel: 'Totem 01',
          stationId: null,
        },
        {
          name: 'Totem 02',
          type: 'CONSUMER',
          accessCode: 'DEMO-T02',
          tableOrLabel: 'Totem 02',
          stationId: null,
        },
        {
          name: 'Cozinha Chapa',
          type: 'KDS',
          accessCode: 'DEMO-K01',
          tableOrLabel: null,
          stationId: chapaId,
        },
      ];

      for (const term of demoTerminals) {
        await tx
          .insert(terminal)
          .values({
            tenantId: demoTenant.id,
            name: term.name,
            type: term.type,
            stationId: term.stationId,
            tableOrLabel: term.tableOrLabel,
            accessCode: term.accessCode,
            pinHash: terminalPinHash,
            isActive: true,
          })
          .onConflictDoUpdate({
            target: terminal.accessCode,
            set: {
              tenantId: demoTenant.id,
              name: term.name,
              type: term.type,
              stationId: term.stationId,
              tableOrLabel: term.tableOrLabel,
              pinHash: terminalPinHash,
              isActive: true,
              updatedAt: new Date(),
            },
          });
      }

      // 8) Cardápio (categorias e produtos idempotentes)
      const productsByName = new Map<string, { id: string; name: string; priceCents: number }>();
      for (const [ci, c] of MENU_SEED.entries()) {
        const stId = stationIdByName.get(c.station) ?? null;
        const [cat] = await tx
          .insert(category)
          .values({
            tenantId: demoTenant.id,
            stationId: stId,
            name: c.category,
            position: ci,
            isActive: true,
          })
          .onConflictDoUpdate({
            target: [category.tenantId, category.name],
            set: { stationId: stId, position: ci, updatedAt: new Date() },
          })
          .returning({ id: category.id });
        if (!cat) throw new Error(`Falha ao gravar categoria ${c.category}`);

        const existingProducts = await tx
          .select({ id: product.id, name: product.name })
          .from(product)
          .where(and(eq(product.tenantId, demoTenant.id), eq(product.categoryId, cat.id)));
        const existingByName = new Map(existingProducts.map((p) => [p.name, p.id]));

        for (const [pi, p] of c.products.entries()) {
          const existingId = existingByName.get(p.name);
          if (existingId) {
            const [updated] = await tx
              .update(product)
              .set({
                stationId: stId,
                description: p.description ?? null,
                priceCents: p.priceCents,
                position: pi,
              })
              .where(eq(product.id, existingId))
              .returning({ id: product.id, name: product.name, priceCents: product.priceCents });
            if (updated) productsByName.set(updated.name, updated);
          } else {
            const [inserted] = await tx
              .insert(product)
              .values({
                tenantId: demoTenant.id,
                categoryId: cat.id,
                stationId: stId,
                name: p.name,
                description: p.description ?? null,
                priceCents: p.priceCents,
                position: pi,
                isAvailable: true,
              })
              .returning({ id: product.id, name: product.name, priceCents: product.priceCents });
            if (inserted) productsByName.set(inserted.name, inserted);
          }
        }
      }

      // 8.1) Grupos de complementos / adicionais idempotentes no X-Burguer
      const xBurguer = productsByName.get('X-Burguer');
      if (xBurguer) {
        const existingGroups = await tx
          .select({ id: modifierGroup.id, name: modifierGroup.name })
          .from(modifierGroup)
          .where(eq(modifierGroup.tenantId, demoTenant.id));
        const groupByName = new Map(existingGroups.map((g) => [g.name, g.id]));

        const demoGroups: {
          name: string;
          minSelect: number;
          maxSelect: number;
          options: { name: string; priceCents: number }[];
        }[] = [
          {
            name: 'Ponto da Carne',
            minSelect: 1,
            maxSelect: 1,
            options: [
              { name: 'Ao ponto', priceCents: 0 },
              { name: 'Bem passado', priceCents: 0 },
              { name: 'Mal passado', priceCents: 0 },
            ],
          },
          {
            name: 'Adicionais da Chapa',
            minSelect: 0,
            maxSelect: 3,
            options: [
              { name: 'Bacon crocante', priceCents: 450 },
              { name: 'Queijo prato extra', priceCents: 350 },
              { name: 'Ovo na chapa', priceCents: 300 },
            ],
          },
        ];

        for (const [gi, grp] of demoGroups.entries()) {
          let groupId = groupByName.get(grp.name);
          if (!groupId) {
            const [createdGrp] = await tx
              .insert(modifierGroup)
              .values({
                tenantId: demoTenant.id,
                name: grp.name,
                minSelect: grp.minSelect,
                maxSelect: grp.maxSelect,
                isActive: true,
                position: gi,
              })
              .returning({ id: modifierGroup.id });
            groupId = createdGrp?.id;
          }
          if (!groupId) continue;

          const existingMods = await tx
            .select({ id: modifier.id, name: modifier.name })
            .from(modifier)
            .where(eq(modifier.modifierGroupId, groupId));
          const modByName = new Map(existingMods.map((m) => [m.name, m.id]));

          for (const [mi, opt] of grp.options.entries()) {
            if (!modByName.has(opt.name)) {
              await tx.insert(modifier).values({
                tenantId: demoTenant.id,
                modifierGroupId: groupId,
                name: opt.name,
                priceCents: opt.priceCents,
                isAvailable: true,
                position: mi,
              });
            }
          }

          await tx
            .insert(productModifierGroup)
            .values({
              productId: xBurguer.id,
              modifierGroupId: groupId,
              position: gi,
            })
            .onConflictDoNothing();
        }
      }

      // 9) Pedidos iniciais (criados apenas se a loja demo ainda não possuir pedidos)
      const [existingOrdersCount] = await tx
        .select({ value: count() })
        .from(order)
        .where(eq(order.tenantId, demoTenant.id));

      if ((existingOrdersCount?.value ?? 0) === 0) {
        const pick = (name: string) => {
          const found = productsByName.get(name);
          if (!found) throw new Error(`Produto não encontrado no seed: ${name}`);
          return found;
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
            .where(eq(tenant.id, demoTenant.id))
            .returning({ value: tenant.orderSeq });
          if (!seq) throw new Error('Falha ao gerar número sequencial do pedido');

          const [created] = await tx
            .insert(order)
            .values({
              tenantId: demoTenant.id,
              number: seq.value,
              status: o.status,
              channel: 'COUNTER',
              customerName: o.customerName,
              totalCents,
            })
            .returning({ id: order.id });
          if (!created) throw new Error('Falha ao criar pedido inicial');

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
      }
    });

    console.log('✔ Seed Marco 1 concluído (100% idempotente).');
    console.log('  Planos: Básico (R$ 149,90) | Profissional (R$ 299,90) | Enterprise (R$ 599,90)');
    console.log('  CMS: hero, about, features, contact, footer');
    console.log('  Plataforma TRONO:');
    console.log('    TRONO_OWNER    owner@trono.com.br / Trono@123');
    console.log('    TRONO_SUPPORT  suporte@trono.com.br / Trono@123');
    console.log('  Cliente Demo (Padaria Demo — Plano Básico, Kiosk Exit PIN: 1234):');
    console.log('    CLIENT_OWNER   admin@demo.com / Admin@123');
    console.log('    CLIENT_MANAGER gerente@demo.com / Admin@123');
    console.log('  Terminais Demo (PIN: 1111): DEMO-T01 | DEMO-T02 | DEMO-K01 (Praça Chapa)');
  } finally {
    await close();
  }
}

main().catch((err: unknown) => {
  console.error('✖ Seed falhou:', err);
  process.exit(1);
});
