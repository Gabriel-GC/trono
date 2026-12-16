import { asc, eq, lead, plan, siteContent } from '@trono/database';
import {
  SITE_SECTION_SCHEMAS,
  createLeadSchema,
  type LeadDTO,
  type PublicSiteDTO,
  type SiteContentMap,
  type SiteSectionKey,
} from '@trono/shared';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { badRequest } from '../errors.js';
import { toLeadDTO, toPlanDTO } from '../mappers.js';
import { RateLimitService } from '../services/rate-limit.js';

export function registerPublicRoutes(app: FastifyInstance, ctx: AppContext) {
  /** Planos ativos ordenados + conteúdo estruturado do site institucional. */
  app.get('/api/public/site', async (): Promise<PublicSiteDTO> => {
    const [activePlans, sections] = await Promise.all([
      ctx.db
        .select()
        .from(plan)
        .where(eq(plan.isActive, true))
        .orderBy(asc(plan.sortOrder), asc(plan.priceCents)),
      ctx.db.select().from(siteContent),
    ]);

    const content: Partial<SiteContentMap> = {};
    for (const row of sections) {
      const schema = SITE_SECTION_SCHEMAS[row.sectionKey as SiteSectionKey];
      if (!schema) continue;
      const parsed = schema.safeParse(row.contentJson);
      if (parsed.success) {
        (content as Record<string, unknown>)[row.sectionKey] = parsed.data;
      }
    }

    return {
      plans: activePlans.map(toPlanDTO),
      content,
    };
  });

  /** Captação pública de leads comerciais do site institucional. */
  app.post('/api/public/leads', async (request, reply): Promise<LeadDTO> => {
    await RateLimitService.enforceRateLimit(ctx.redis, reply, {
      bucket: 'public-leads',
      identifier: request.ip || 'unknown',
      max: 10,
      windowSeconds: 600,
      message: 'Recebemos muitas solicitações recentes deste endereço. Aguarde alguns minutos.',
    });
    const input = createLeadSchema.parse(request.body);

    if (input.interestedPlanId) {
      const [p] = await ctx.db
        .select({ id: plan.id })
        .from(plan)
        .where(eq(plan.id, input.interestedPlanId))
        .limit(1);
      if (!p) throw badRequest('Plano de interesse inválido');
    }

    const [created] = await ctx.db
      .insert(lead)
      .values({
        name: input.name,
        businessName: input.businessName,
        email: input.email,
        phone: input.phone,
        interestedPlanId: input.interestedPlanId ?? null,
        message: input.message ?? null,
        status: 'NEW',
      })
      .returning();

    if (!created) throw new Error('Falha ao registrar lead');
    return reply.status(201).send(toLeadDTO(created));
  });
}
