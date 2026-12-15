import { z } from 'zod';
import type { SiteSectionKey } from './enums.js';

/**
 * Schemas Zod estruturados para o CMS do site institucional (`site_content`).
 *
 * Segurança: nenhum campo aceita tags HTML (`<...>`), prevenindo injeção de HTML/XSS
 * arbitrário. O frontend institucional renderiza os dados em componentes tipados.
 */

const NO_HTML_REGEX = /^[^<>]*$/;

const plainText = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .regex(NO_HTML_REGEX, 'Tags HTML não são permitidas no conteúdo estruturado');

const safeHref = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^(\/[a-zA-Z0-9\-_/#?=&]*|#[a-zA-Z0-9\-_]+|https?:\/\/[^\s<>]+)$/, 'Link inválido');

export const heroContentSchema = z.object({
  badge: plainText(2, 80),
  title: plainText(5, 160),
  subtitle: plainText(10, 400),
  primaryCtaLabel: plainText(2, 48),
  primaryCtaHref: safeHref,
  secondaryCtaLabel: plainText(2, 48),
  secondaryCtaHref: safeHref,
  highlights: z.array(plainText(2, 100)).min(1).max(6),
});
export type HeroContent = z.infer<typeof heroContentSchema>;

export const aboutContentSchema = z.object({
  title: plainText(4, 140),
  description: plainText(10, 800),
  pillars: z
    .array(
      z.object({
        title: plainText(2, 80),
        description: plainText(5, 280),
      }),
    )
    .min(1)
    .max(6),
});
export type AboutContent = z.infer<typeof aboutContentSchema>;

export const featuresContentSchema = z.object({
  title: plainText(4, 140),
  subtitle: plainText(5, 320),
  items: z
    .array(
      z.object({
        key: z
          .string()
          .trim()
          .min(2)
          .max(40)
          .regex(/^[a-z0-9-]+$/),
        title: plainText(2, 90),
        description: plainText(5, 280),
      }),
    )
    .min(1)
    .max(12),
});
export type FeaturesContent = z.infer<typeof featuresContentSchema>;

export const contactContentSchema = z.object({
  title: plainText(4, 140),
  subtitle: plainText(5, 320),
  email: z.email().trim().toLowerCase(),
  phone: plainText(8, 32),
  whatsapp: plainText(8, 32),
  address: plainText(4, 200),
  businessHours: plainText(4, 120),
});
export type ContactContent = z.infer<typeof contactContentSchema>;

export const footerContentSchema = z.object({
  brandTagline: plainText(4, 180),
  copyrightText: plainText(4, 160),
  links: z
    .array(
      z.object({
        label: plainText(2, 48),
        href: safeHref,
      }),
    )
    .max(10),
});
export type FooterContent = z.infer<typeof footerContentSchema>;

export interface SiteContentMap {
  hero: HeroContent;
  about: AboutContent;
  features: FeaturesContent;
  contact: ContactContent;
  footer: FooterContent;
}

export const SITE_SECTION_SCHEMAS: { [K in SiteSectionKey]: z.ZodType<SiteContentMap[K]> } = {
  hero: heroContentSchema,
  about: aboutContentSchema,
  features: featuresContentSchema,
  contact: contactContentSchema,
  footer: footerContentSchema,
};

export const upsertSiteContentSchema = z.discriminatedUnion('sectionKey', [
  z.object({ sectionKey: z.literal('hero'), contentJson: heroContentSchema }),
  z.object({ sectionKey: z.literal('about'), contentJson: aboutContentSchema }),
  z.object({ sectionKey: z.literal('features'), contentJson: featuresContentSchema }),
  z.object({ sectionKey: z.literal('contact'), contentJson: contactContentSchema }),
  z.object({ sectionKey: z.literal('footer'), contentJson: footerContentSchema }),
]);
export type UpsertSiteContentInput = z.infer<typeof upsertSiteContentSchema>;

export function parseSiteSectionContent<K extends SiteSectionKey>(sectionKey: K, data: unknown): SiteContentMap[K] {
  return SITE_SECTION_SCHEMAS[sectionKey].parse(data);
}
