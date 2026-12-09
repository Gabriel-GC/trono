/**
 * Valores monetários trafegam e são persistidos SEMPRE como inteiros em
 * centavos para evitar erros de ponto flutuante.
 */
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatCents(cents: number): string {
  return brl.format(cents / 100);
}

/** Converte "12,50" | "12.50" | 12.5 em 1250. Retorna null se inválido. */
export function toCents(value: string | number): number | null {
  let normalized: number;
  if (typeof value === 'number') {
    normalized = value;
  } else {
    const raw = value.trim();
    // Com vírgula: formato pt-BR ("1.234,56"). Sem vírgula: ponto é decimal ("12.5").
    normalized = raw.includes(',') ? Number(raw.replace(/\./g, '').replace(',', '.')) : Number(raw);
  }
  if (!Number.isFinite(normalized) || normalized < 0) return null;
  return Math.round(normalized * 100);
}
