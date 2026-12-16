# 👑 TRONO — Plataforma SaaS de Autoatendimento & KDS

Plataforma **SaaS multi-tenant** para autoatendimento (Totens / Kiosk), gestão de pedidos em tempo real, KDS por praça de cozinha e administração centralizada para restaurantes, padarias e lanchonetes.

---

## Sumário

- [Stack Tecnológica](#stack-tecnológica)
- [Estrutura do Monorepo](#estrutura-do-monorepo)
- [Como Rodar (Dev Local e Rede Wi-Fi)](#como-rodar-dev-local-e-rede-wi-fi)
- [Credenciais e Dados do Seed](#credenciais-e-dados-do-seed)
- [Scripts](#scripts)
- [Variáveis de Ambiente](#variáveis-de-ambiente)
- [Modelo de Dados (`packages/database`)](#modelo-de-dados-packagesdatabase)
- [Escopos, Papéis (RBAC) e Isolamento](#escopos-papéis-rbac-e-isolamento)
- [Planos, Limites Transacionais e Sessão Única de Terminais](#planos-limites-transacionais-e-sessão-única-de-terminais)
- [API REST & Tempo Real (Socket.io)](#api-rest--tempo-real-socketio)
- [Roadmap dos Marcos](#roadmap-dos-marcos)
- [Changelog Técnico](#changelog-técnico)

---

## Stack Tecnológica

| Camada | Tecnologia |
|---|---|
| Monorepo | **`npm workspaces`** + **Turborepo** (exclusivamente `npm`, sem `pnpm`) |
| Linguagem | TypeScript estrito ponta a ponta (valores monetários sempre em centavos inteiros `priceCents`) |
| API (`apps/api`) | Node.js, Fastify 5, Socket.io 4 + `@socket.io/redis-adapter`, Zod 4 |
| Autenticação | Better Auth (self-hosted, cookie `httpOnly`) + Tokens HMAC assinados para Terminais (`CONSUMER` / `KDS`) |
| Banco (`packages/database`) | PostgreSQL 16 + Drizzle ORM + `drizzle-kit` |
| Cache / Tempo Real | Redis 7 (Pub/Sub Socket.io + trava de sessão única `activeDeviceId` por terminal) |
| Frontend (`apps/dashboard`) | Next.js 16 (App Router), React 19, Tailwind CSS 4, TanStack Query 5, Socket.io Client |
| Compartilhado (`packages/shared`) | Enums, schemas Zod, matrizes RBAC, limites de plano, contratos CMS e eventos Socket.io |

---

## Estrutura do Monorepo

```text
/
├── apps/
│   ├── api/                 # Fastify + Socket.io + Better Auth + Guards SaaS (0.0.0.0:3001)
│   │   └── src/
│   │       ├── server.ts          # bootstrap + graceful shutdown
│   │       ├── app.ts             # montagem (DI explícita via AppContext)
│   │       ├── auth.ts            # Better Auth (adapter Drizzle + trustedOrigins LAN)
│   │       ├── guards.ts          # requirePlatformRole, requireTenantRole, requireTerminalAuth
│   │       ├── terminal-token.ts  # assinatura/validação HMAC de tokens de terminais
│   │       ├── realtime.ts        # Socket.io + redis-adapter + emitTenantStatusChanged / emitTerminalRevoked
│   │       ├── services/          # PlanLimitsService (transacional) e AuditService (audit_logs)
│   │       └── routes/            # auth, admin, health, public, tenants, terminals, members, menu, orders
│   └── dashboard/           # Next.js App Router (0.0.0.0:3000) — Site (/), Área do Cliente e Backoffice (/trono-admin)
├── packages/
│   ├── database/            # Schema Drizzle completo, client, migrations e seed 100% idempotente
│   └── shared/              # Enums, Zod schemas (planos, terminais, CMS, leads), RBAC e limites
├── docker-compose.yml       # PostgreSQL 16 + Redis 7
├── .env.example             # Variáveis documentadas
├── package.json             # npm workspaces + scripts raiz
└── turbo.json
```

---

## Como Rodar (Dev Local e Rede Wi-Fi)

```bash
# 1. Instalar dependências
npm install

# 2. Subir PostgreSQL 16 e Redis 7
npm run infra:up

# 3. Sincronizar schema e popular dados iniciais (idempotente)
npm run db:push
npm run db:seed

# 4. Iniciar API (:3001) e Dashboard (:3000)
npm run dev
```

- **Acesso local:** `http://localhost:3000` (API em `http://localhost:3001/health`)
- **Acesso em outros dispositivos no mesmo Wi-Fi:** abra `http://<IP-DA-MAQUINA>:3000` (o dashboard resolve automaticamente a API em `http://<IP-DA-MAQUINA>:3001`, com suporte a `allowedDevOrigins` no Next.js 16 e `ALLOW_LAN_ORIGINS=true` na API).

---

## Credenciais e Dados do Seed

O comando `npm run db:seed` é **100% idempotente** (baseado em upserts por chaves naturais — pode ser executado repetidas vezes sem duplicar registros).

### 1. Equipe Interna da Plataforma TRONO (`scope: PLATFORM`)
| Papel (`platformRole`) | E-mail | Senha |
|---|---|---|
| `TRONO_OWNER` | `owner@trono.com.br` | `Trono@123` |
| `TRONO_SUPPORT` | `suporte@trono.com.br` | `Trono@123` |

### 2. Estabelecimento Demo (`Padaria Demo` — `slug: padaria-demo`, Plano **Básico**, Status `ACTIVE`)
- **PIN Gerencial de Saída do Modo Kiosk (`kioskExitPin`):** `1234` (armazenado como hash)

| Papel (`membership.role`) | Escopo | E-mail | Senha |
|---|---|---|---|
| `CLIENT_OWNER` | `TENANT` | `admin@demo.com` | `Admin@123` |
| `CLIENT_MANAGER` | `TENANT` | `gerente@demo.com` | `Admin@123` |

### 3. Terminais Pareados da Loja Demo
| Nome | Tipo (`type`) | Praça (`station`) | `accessCode` | PIN |
|---|---|---|---|---|
| `Totem 01` | `CONSUMER` | — (`Totem 01`) | `DEMO-T01` | `1111` |
| `Totem 02` | `CONSUMER` | — (`Totem 02`) | `DEMO-T02` | `1111` |
| `Cozinha Chapa` | `KDS` | `Chapa` | `DEMO-K01` | `1111` |

### 4. Planos SaaS Cadastrados
| Plano (`slug`) | Preço Mensal (`priceCents`) | Usuários Painel | Telas Cliente (`CONSUMER`) | Telas Cozinha (`KDS`) | Destaque |
|---|---:|---:|---:|---:|:-:|
| **Básico** (`basico`) | R$ 149,90 (`14990`) | 2 | 5 | 1 | — |
| **Profissional** (`profissional`) | R$ 299,90 (`29990`) | 5 | 15 | 3 | ⭐ |
| **Enterprise** (`enterprise`) | R$ 599,90 (`59990`) | 15 | 40 | 10 | — |

---

## Scripts

| Script | Descrição |
|---|---|
| `npm run dev` | Compila pacotes internos e inicia API + Dashboard em modo watch |
| `npm run build` | Build completo de produção em todos os workspaces |
| `npm run typecheck` | Validação TypeScript estrita (`tsc --noEmit`) em todos os pacotes e apps |
| `npm run infra:up` / `infra:down` | Sobe / derruba PostgreSQL 16 e Redis 7 via Docker Compose |
| `npm run db:push` | Sincroniza o schema Drizzle diretamente no PostgreSQL |
| `npm run db:seed` | Popula/atualiza planos, CMS, contas TRONO, loja demo e terminais (idempotente) |
| `npm run db:generate` / `db:migrate` | Gera e aplica migrations SQL versionadas |
| `npm run db:studio` | Abre o Drizzle Studio |

---

## Variáveis de Ambiente

Todas as variáveis ficam centralizadas em um único [`.env`](./.env) na raiz (documentado em [`.env.example`](./.env.example)):

- `DATABASE_URL` — string de conexão PostgreSQL 16
- `REDIS_URL` — string de conexão Redis 7
- `API_HOST` / `API_PORT` — bind da API (`0.0.0.0:3001`)
- `CORS_ORIGINS` / `ALLOW_LAN_ORIGINS` — controle de origens HTTP e WebSocket
- `BETTER_AUTH_URL` / `BETTER_AUTH_SECRET` — assinatura de sessões Better Auth e tokens HMAC de terminais
- `NEXT_PUBLIC_API_PORT` / `NEXT_PUBLIC_API_URL` — resolução automática da API pelo navegador

---

## Modelo de Dados (`packages/database`)

```mermaid
erDiagram
  plans ||--o{ tenant : "assina"
  plans ||--o{ leads : "interesse"
  user ||--o{ session : "possui"
  user ||--o{ account : "credenciais"
  user ||--o{ membership : "membro"
  user ||--o{ site_content : "atualiza"
  user ||--o{ audit_logs : "ator"
  tenant ||--o{ membership : "equipe"
  tenant ||--o{ stations : "pracas"
  tenant ||--o{ terminals : "telas"
  stations ||--o{ terminals : "filtra KDS"
  tenant ||--o{ category : "cardapio"
  category ||--o{ product : "agrupa"
  product ||--o{ product_modifier_groups : "complementos"
  modifier_groups ||--o{ modifiers : "opcoes"
  modifier_groups ||--o{ product_modifier_groups : "vinculo"
  tenant ||--o{ order : "pedidos"
  order ||--|{ order_item : "itens"
  tenant ||--o{ audit_logs : "alvo"
```

### Tabelas Principais
- **Autenticação & Usuários (`auth.ts`):** `user` (com `scope`, `platform_role`, `must_change_password`, `is_active`), `session`, `account`, `verification`.
- **Planos SaaS (`plans.ts`):** `plans` (`price_cents`, `billing_cycle`, `max_dashboard_users`, `max_consumer_screens`, `max_kds_screens`, `features_json`, `is_featured`, `is_active`, `sort_order`).
- **Multi-Tenant (`tenant.ts`):** `tenant` (`plan_id`, `status`: `ACTIVE | SUSPENDED | BLOCKED`, `status_reason`, `document`, `contact_phone`, `kiosk_exit_pin_hash`, `custom_max_consumer_screens`, `custom_max_kds_screens`, `order_seq`) e `membership` (`CLIENT_OWNER | CLIENT_MANAGER | CLIENT_STAFF`).
- **Operação & Cardápio (`menu.ts`, `orders.ts`):** `stations`, `category`, `product`, `modifier_groups`, `modifiers`, `product_modifier_groups`, `order`, `order_item`.
- **Terminais (`terminals.ts`):** `terminals` (`type`: `CONSUMER | KDS`, `station_id`, `table_or_label`, `access_code` único, `pin_hash`, `active_device_id`, `last_seen_at`, `is_active`).
- **CMS, Comercial & Auditoria (`platform.ts`):** `site_content` (`hero | about | features | contact | footer` validado sem HTML arbitrário), `leads` (`NEW | CONTACTED | CONVERTED | ARCHIVED`) e `audit_logs` (`PLATFORM | TENANT | SYSTEM`).

---

## Escopos, Papéis (RBAC) e Isolamento

A API impõe isolamento estrito entre **3 contextos de autenticação** mutuamente exclusivos, com instâncias separadas de sessão no Better Auth (`cookiePrefix: 'trono_client'` em `/api/auth/*` vs `cookiePrefix: 'trono_admin'` em `/api/admin-auth/*`):

1. **Plataforma TRONO (`requirePlatformRole`)** — requer sessão corporativa (`trono_admin`) com `user.scope === 'PLATFORM'` e `user.isActive === true`. Usuários `TENANT` recebem `HTTP 403` em qualquer rota `/api/admin/*`, o último `TRONO_OWNER` ativo jamais pode ser rebaixado/desativado (`HTTP 409`), e `TRONO_ADMIN` gerencia apenas papéis abaixo dele (`TRONO_SUPPORT` e `TRONO_CONTENT`):

| Recurso (`/trono-admin` & `/api/admin/*`) | `TRONO_OWNER` | `TRONO_ADMIN` | `TRONO_SUPPORT` | `TRONO_CONTENT` |
|---|:-:|:-:|:-:|:-:|
| Visão Geral Master (`/trono-admin`) | ✅ | ✅ | ✅ (resumido) | ✅ (resumido) |
| Clientes-TRONO — Visualizar | ✅ | ✅ | ✅ | — |
| Clientes-TRONO — Criar / Editar / Trocar Plano / Bloquear | ✅ | ✅ | — | — |
| Clientes-TRONO — Resetar Senha / Desvincular Telas | ✅ | ✅ | ✅ | — |
| Equipe Interna TRONO (`/trono-admin/team`) | ✅ (total) | ✅ (`SUPPORT` / `CONTENT`) | — | — |
| Planos e Preços (`/trono-admin/plans`) | ✅ (total) | 👁️ (somente leitura) | — | — |
| CMS do Site Institucional (`/trono-admin/cms`) | ✅ | ✅ | — | ✅ |
| Leads do Site (`/trono-admin/leads`) | ✅ | ✅ | ✅ (status) | — |
| Logs de Auditoria (`/trono-admin/audit`) | ✅ | ✅ | — | — |

2. **Estabelecimento / Cliente-TRONO (`requireTenantRole` / `requireTenant`)** — requer sessão Better Auth (`trono_client`) com `user.scope === 'TENANT'`, `user.isActive === true`, vínculo em `membership` e **`tenant.status === 'ACTIVE'`** (retorna `HTTP 403 TENANT_SUSPENDED` com motivo caso suspenso/bloqueado):

| Permissão | `CLIENT_OWNER` | `CLIENT_MANAGER` | `CLIENT_STAFF` |
|---|:-:|:-:|:-:|
| `tenant:read` | ✅ | ✅ | ✅ |
| `tenant:update` | ✅ | — | — |
| `members:read` | ✅ | ✅ | — |
| `members:manage` | ✅ | — | — |
| `terminals:read` / `terminals:manage` | ✅ | ✅ | — |
| `menu:read` | ✅ | ✅ | ✅ |
| `menu:manage` | ✅ | ✅ | — |
| `orders:read` / `orders:update-status` | ✅ | ✅ | ✅ |
| `orders:create` / `orders:cancel` | ✅ | ✅ | — |

3. **Terminais Pareados (`requireTerminalAuth(expectedType)`)** — requer token HMAC assinado (`x-terminal-token` ou `Authorization: Bearer trm....`):
   - Um terminal `CONSUMER` **jamais** acessa rotas `KDS`, `TENANT` (Dashboard) ou `PLATFORM` (`HTTP 403`), e vice-versa.
   - Confere a cada requisição `terminal.isActive === true`, `tenant.status === 'ACTIVE'` e a igualdade `deviceId === activeDeviceId` no Redis e no PostgreSQL.

---

## Planos, Limites Transacionais e Sessão Única de Terminais

- **Cálculo de limites (`getEffectiveTenantLimits`):** prioriza `tenant.customMaxConsumerScreens` e `tenant.customMaxKdsScreens` quando definidos; caso contrário aplica os limites do `plan` vinculado.
- **`PlanLimitsService`:** executa `SELECT ... FOR UPDATE` no `tenant` dentro de transação PostgreSQL antes de adicionar/reativar membros do painel (`maxDashboardUsers`), telas `CONSUMER` (`maxConsumerScreens`) ou telas `KDS` (`maxKdsScreens`), lançando `HTTP 403` com `{ error: "PLAN_LIMIT_REACHED", resource, limit, inUse }`.
- **Sessão Única de Terminal:** ao autenticar em `POST /api/terminals/authenticate` com um novo `deviceId`, a API atualiza PostgreSQL + Redis e emite `terminal:revoked` na sala `terminal:{terminalId}` via Socket.io para desconectar imediatamente o dispositivo anterior.
- **Auto-cadastro público desativado:** `POST /api/auth/sign-up/*` e `POST /tenants` (por usuários não-plataforma) retornam `HTTP 403 SELF_SIGNUP_DISABLED`.

---

## API REST & Tempo Real (Socket.io)

### Rotas Públicas e de Fundação SaaS (Marcos 1 e 2)
| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `GET` | `/health` | Público | Saúde do PostgreSQL e Redis (`200 OK`) |
| `GET` | `/api/public/site` | Público | Planos ativos ordenados + seções estruturadas do `site_content` (alimenta `/`) |
| `POST` | `/api/public/leads` | Público | Registra novo lead comercial enviado pelo formulário de `/#contato` |
| `POST` | `/api/terminals/authenticate` | Público (PIN) | Pareia terminal (`accessCode`, `pin`, `deviceId`) e revoga sessão anterior |
| `POST` | `/api/terminals/verify-exit-pin` | Terminal | Valida `kioskExitPin` gerencial para saída do modo Kiosk |
| `GET` | `/api/terminals` / `POST` / `PATCH :id` | `CLIENT_OWNER` / `CLIENT_MANAGER` | Gestão de terminais do estabelecimento com `PlanLimitsService` |

### Rotas do Backoffice Master (`/api/admin/*` — Marco 3)
| Método | Rota | Papéis Permitidos (`PLATFORM`) | Descrição |
|---|---|---|---|
| `GET` | `/api/admin/me` | Sessão `trono_admin` | Retorna identidade e escopo da sessão corporativa |
| `GET` | `/api/admin/overview` | Todos os papéis `PLATFORM` | KPIs reais (clientes, telas, MRR estimado, leads `NEW`), últimos leads e auditoria |
| `GET` | `/api/admin/clients` | `OWNER`, `ADMIN`, `SUPPORT` | Lista clientes com busca, filtros, plano, dono e uso real vs. limites |
| `GET` | `/api/admin/clients/:tenantId` | `OWNER`, `ADMIN`, `SUPPORT` | Detalhes completos do cliente, membros e terminais pareados |
| `POST` | `/api/admin/clients` | `OWNER`, `ADMIN` | Provisiona tenant + `CLIENT_OWNER` + praça opcional em transação, retorna `temporaryPassword` única e converte lead |
| `PATCH` | `/api/admin/clients/:tenantId` | `OWNER`, `ADMIN` | Atualiza cadastro, plano e overrides (retorna `warnings` sem apagar telas em downgrade) |
| `PATCH` | `/api/admin/clients/:tenantId/status` | `OWNER`, `ADMIN` | Suspende/bloqueia/reativa tenant com motivo, revoga sessões/Redis e emite `tenant:status-changed` |
| `POST` | `/api/admin/clients/:tenantId/reset-password` | `OWNER`, `ADMIN`, `SUPPORT` | Gera nova senha temporária para usuário do tenant, revoga sessões e grava auditoria |
| `POST` | `/api/admin/clients/:tenantId/terminals/:terminalId/revoke` | `OWNER`, `ADMIN`, `SUPPORT` | Desvincula `activeDeviceId` no PG/Redis e emite `terminal:revoked` |
| `GET` | `/api/admin/team` | `OWNER`, `ADMIN` | Lista membros internos `PLATFORM` |
| `POST` | `/api/admin/team` | `OWNER`, `ADMIN` | Cria membro interno respeitando hierarquia e retorna `temporaryPassword` |
| `PATCH` | `/api/admin/team/:userId` | `OWNER`, `ADMIN` | Atualiza nome/papel/status (protegendo hierarquia e último `TRONO_OWNER`) |
| `POST` | `/api/admin/team/:userId/reset-password` | `OWNER`, `ADMIN` | Reseta senha temporária de membro interno respeitando hierarquia |
| `GET` | `/api/admin/plans` | `OWNER`, `ADMIN` | Lista todos os planos com contagem de clientes vinculados |
| `POST` / `PATCH` / `DELETE` | `/api/admin/plans` / `:planId` | `OWNER` | Cria, edita (destaque único) e exclui planos sem clientes vinculados (`409` se em uso) |
| `GET` / `PUT` | `/api/admin/cms` / `:sectionKey` | `OWNER`, `ADMIN`, `CONTENT` | Lê e salva seções estruturadas (`hero`, `about`, `features`, `contact`, `footer`) |
| `GET` / `PATCH` | `/api/admin/leads` / `:leadId/status` | `OWNER`, `ADMIN`, `SUPPORT` | Lista leads com filtros e atualiza status comercial |
| `GET` | `/api/admin/audit` | `OWNER`, `ADMIN` | Trilha paginada filtrável por `action`, `actorUserId`, `targetTenantId` e datas |

### Eventos Socket.io (`@trono/shared`)
- Salas: `tenant:{tenantId}` e `terminal:{terminalId}`
- Eventos servidor → cliente: `order:created`, `order:updated`, `menu:changed`, `tenant:status-changed`, `terminal:revoked`

---

## Roadmap dos Marcos

- [x] **Marco 1 — Fundação SaaS da TRONO:** Banco de dados SaaS (`plans`, `terminals`, `site_content`, `leads`, `audit_logs`, `stations`, complementos), escopos `PLATFORM` / `TENANT` / `TERMINAL`, guards RBAC, `PlanLimitsService` transacional, trava de sessão única de terminais (Redis + Socket.io), `AuditService`, rotas públicas base e seed 100% idempotente.
- [x] **Marco 2 — Site Institucional Público & Captação Comercial (`/`):** Landing page dinâmica alimentada por `GET /api/public/site`, identidade oficial TRONO (`#0B1320` Noite de Salomão e `#C5A059` Ouro Templo), vitrine de planos com pré-seleção automática e formulário de leads integrado a `POST /api/public/leads`.
- [x] **Marco 3 — Backoffice Master da TRONO (`/trono-admin`):** Login corporativo isolado (`trono_admin`), gestão completa de Clientes-TRONO (provisionamento com credenciais copiáveis, downgrade seguro com avisos, reset de senha, revogação de terminais e suspensão/bloqueio em tempo real), conversão de leads, planos dinâmicos, editor CMS estruturado, equipe interna hierárquica e trilha de auditoria.
- [ ] **Marco 4 — Painel do Estabelecimento Evoluído & Importação Excel:** Gestão visual de praças, complementos, terminais, financeiro e importação em lote de cardápio.
- [ ] **Marco 5 — Operação de Ponta (`/totem` Kiosk Blindado & `/kds` por Praça):** Interfaces dedicadas de autoatendimento e cozinha em tempo real.

---

## Changelog Técnico

### Marco 3 — Backoffice Master da TRONO (`/trono-admin`) (2026-12-16)
- **`packages/shared`:** expandidos DTOs, schemas Zod (`adminCreateClientSchema`, `adminUpdateClientSchema`, `adminCreatePlatformUserSchema`, `adminListAuditQuerySchema`, etc.) e matriz hierárquica `PLATFORM_PERMISSIONS` + `canManagePlatformRole` (`TRONO_OWNER`, `TRONO_ADMIN`, `TRONO_SUPPORT`, `TRONO_CONTENT`).
- **`apps/api`:** isoladas as sessões Better Auth entre Área do Cliente (`/api/auth/*`, cookie `trono_client`) e Backoffice Master (`/api/admin-auth/*`, cookie `trono_admin`); implementadas todas as rotas `/api/admin/*` (`me`, `overview`, `clients`, `team`, `plans`, `cms`, `leads`, `audit`) com transações PostgreSQL, trava do último `TRONO_OWNER`, revogação imediata de sessões/terminais via Redis + Socket.io e registro automático em `audit_logs`.
- **`apps/dashboard`:** construído o Backoffice Master completo em `/trono-admin/*` (`login`, visão geral, clientes, leads com conversão em 1 clique, planos e preços com sincronização instantânea na vitrine pública, editor CMS estruturado em 5 abas, equipe interna TRONO e auditoria paginada com inspeção de JSON), sem qualquer exposição de links para `/trono-admin` nas páginas públicas ou de estabelecimentos.

### Marco 2 — Site Institucional Público (`/`) (2026-12-15)
- **`apps/dashboard`:** construída a landing page pública dinâmica em `/` consumindo `GET /api/public/site` com fallback resiliente, identidade visual oficial TRONO (`#0B1320` + `#C5A059`, `tabular-nums`), composição visual da arquitetura Totem → KDS → Painel, cards dinâmicos de planos com pré-seleção em `#contato`, captação de leads via `POST /api/public/leads` e tela informativa de provisionamento em `/signup`.

### Marco 1 — Fundação SaaS (2026-12-14)
- **`packages/shared`:** adicionados enums SaaS (`UserScope`, `ActorScope`, `PlatformRole`, `TenantRole`, `TenantStatus`, `TerminalType`, `BillingCycle`, `LeadStatus`, `SiteSectionKey`), matrizes RBAC (`PERMISSIONS`, `PLATFORM_PERMISSIONS`), helper `getEffectiveTenantLimits`, schemas Zod sem HTML arbitrário para `siteContent` (`hero`, `about`, `features`, `contact`, `footer`) e contratos Socket.io (`tenant:status-changed`, `terminal:revoked`).
- **`packages/database`:** criadas tabelas `plans`, `stations`, `terminals`, `site_content`, `leads`, `audit_logs`, `modifier_groups`, `modifiers` e `product_modifier_groups`; estendidas `user` e `tenant`; padronizados papéis de `membership` para `CLIENT_OWNER | CLIENT_MANAGER | CLIENT_STAFF`; reescrito `seed.ts` de forma 100% idempotente via upserts.
- **`apps/api`:** implementados `requirePlatformRole`, `requireTenantRole` (com bloqueio `403 TENANT_SUSPENDED`), `requireTerminalAuth` (HMAC + sessão única Redis/PostgreSQL + isolamento por tipo), `PlanLimitsService` (`403 PLAN_LIMIT_REACHED`), `AuditService`, rotas `/api/terminals/*`, `/api/public/site`, `/api/public/leads` e bloqueio de auto-cadastro público (`403 SELF_SIGNUP_DISABLED`).
- **`apps/dashboard`:** migrados papéis para `CLIENT_OWNER | CLIENT_MANAGER | CLIENT_STAFF`, adicionada reação em tempo real a `tenant:status-changed` e desativado fluxo público de auto-criação de conta/estabelecimento preservando integralmente `/login`, `/orders`, `/menu` e `/team`.
