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
│   │       └── routes/            # auth, health, public, tenants, terminals, members, menu, orders
│   └── dashboard/           # Next.js App Router (0.0.0.0:3000)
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

A API impõe isolamento estrito entre **3 contextos de autenticação** mutuamente exclusivos:

1. **Plataforma TRONO (`requirePlatformRole`)** — requer sessão Better Auth com `user.scope === 'PLATFORM'` e `user.isActive === true`:
   - `TRONO_OWNER`: controle total (usuários internos, planos, clientes, CMS, leads e auditoria).
   - `TRONO_ADMIN`: gestão de clientes, planos, CMS, leads e auditoria.
   - `TRONO_SUPPORT`: atendimento de clientes, suporte, leads e leitura de auditoria.
   - `TRONO_CONTENT`: gestão de conteúdo institucional (`site_content`) e leitura de planos.
2. **Estabelecimento / Cliente-TRONO (`requireTenantRole` / `requireTenant`)** — requer sessão Better Auth com `user.scope === 'TENANT'`, `user.isActive === true`, vínculo em `membership` e **`tenant.status === 'ACTIVE'`** (retorna `HTTP 403 TENANT_SUSPENDED` com motivo caso suspenso/bloqueado):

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

### Novas Rotas Públicas e de Fundação SaaS (Marco 1)
| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `GET` | `/health` | Público | Saúde do PostgreSQL e Redis (`200 OK`) |
| `GET` | `/api/public/site` | Público | Planos ativos ordenados + seções estruturadas do `site_content` |
| `POST` | `/api/public/leads` | Público | Registra novo lead comercial validado via Zod |
| `POST` | `/api/terminals/authenticate` | Público (PIN) | Pareia terminal (`accessCode`, `pin`, `deviceId`) e revoga sessão anterior |
| `POST` | `/api/terminals/verify-exit-pin` | Terminal | Valida `kioskExitPin` gerencial para saída do modo Kiosk |
| `GET` | `/api/terminals` / `POST` / `PATCH :id` | `CLIENT_OWNER` / `CLIENT_MANAGER` | Gestão de terminais do estabelecimento com `PlanLimitsService` |
| `GET` | `/api/platform/me` | `PLATFORM` | Identidade e papel do operador interno TRONO |
| `PATCH` | `/api/platform/tenants/:id/status` | `TRONO_OWNER` / `TRONO_ADMIN` | Suspende/bloqueia/reativa tenant + `audit_logs` + `tenant:status-changed` |

### Eventos Socket.io (`@trono/shared`)
- Salas: `tenant:{tenantId}` e `terminal:{terminalId}`
- Eventos servidor → cliente: `order:created`, `order:updated`, `menu:changed`, `tenant:status-changed`, `terminal:revoked`

---

## Roadmap dos Marcos

- [x] **Marco 1 — Fundação SaaS da TRONO:** Banco de dados SaaS (`plans`, `terminals`, `site_content`, `leads`, `audit_logs`, `stations`, complementos), escopos `PLATFORM` / `TENANT` / `TERMINAL`, guards RBAC, `PlanLimitsService` transacional, trava de sessão única de terminais (Redis + Socket.io), `AuditService`, rotas públicas base e seed 100% idempotente.
- [ ] **Marco 2 — Site Institucional Público & Captação Comercial:** Landing page dinâmica integrada ao `site_content` e planos, formulário de leads.
- [ ] **Marco 3 — Painel `/trono-admin` (Backoffice SaaS):** Gestão de tenants, provisionamento de contas, suspensão/bloqueio em tempo real, planos, CMS, leads e auditoria.
- [ ] **Marco 4 — Painel do Estabelecimento Evoluído & Importação Excel:** Gestão visual de praças, complementos, terminais e importação em lote de cardápio.
- [ ] **Marco 5 — Operação de Ponta (`/totem` Kiosk Blindado & `/kds` por Praça):** Interfaces dedicadas de autoatendimento e cozinha em tempo real.

---

## Changelog Técnico

### Marco 1 — Fundação SaaS (2026-12-14)
- **`packages/shared`:** adicionados enums SaaS (`UserScope`, `ActorScope`, `PlatformRole`, `TenantRole`, `TenantStatus`, `TerminalType`, `BillingCycle`, `LeadStatus`, `SiteSectionKey`), matrizes RBAC (`PERMISSIONS`, `PLATFORM_PERMISSIONS`), helper `getEffectiveTenantLimits`, schemas Zod sem HTML arbitrário para `siteContent` (`hero`, `about`, `features`, `contact`, `footer`) e contratos Socket.io (`tenant:status-changed`, `terminal:revoked`).
- **`packages/database`:** criadas tabelas `plans`, `stations`, `terminals`, `site_content`, `leads`, `audit_logs`, `modifier_groups`, `modifiers` e `product_modifier_groups`; estendidas `user` e `tenant`; padronizados papéis de `membership` para `CLIENT_OWNER | CLIENT_MANAGER | CLIENT_STAFF`; reescrito `seed.ts` de forma 100% idempotente via upserts.
- **`apps/api`:** implementados `requirePlatformRole`, `requireTenantRole` (com bloqueio `403 TENANT_SUSPENDED`), `requireTerminalAuth` (HMAC + sessão única Redis/PostgreSQL + isolamento por tipo), `PlanLimitsService` (`403 PLAN_LIMIT_REACHED`), `AuditService`, rotas `/api/terminals/*`, `/api/public/site`, `/api/public/leads` e bloqueio de auto-cadastro público (`403 SELF_SIGNUP_DISABLED`).
- **`apps/dashboard`:** migrados papéis para `CLIENT_OWNER | CLIENT_MANAGER | CLIENT_STAFF`, adicionada reação em tempo real a `tenant:status-changed` e desativado fluxo público de auto-criação de conta/estabelecimento preservando integralmente `/login`, `/orders`, `/menu` e `/team`.
