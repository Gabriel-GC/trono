import { auditLog, type AuditLog, type DbOrTx } from '@trono/database';
import { recordAuditLogSchema, type RecordAuditLogInput } from '@trono/shared';

/**
 * Grava um evento na trilha de auditoria (`audit_logs`).
 * Aceita tanto `db` quanto uma transação `tx` do Drizzle.
 */
export async function recordAuditLog(db: DbOrTx, input: RecordAuditLogInput): Promise<AuditLog> {
  const parsed = recordAuditLogSchema.parse(input);
  const [created] = await db
    .insert(auditLog)
    .values({
      actorUserId: parsed.actorUserId ?? null,
      actorScope: parsed.actorScope,
      targetTenantId: parsed.targetTenantId ?? null,
      action: parsed.action,
      metadataJson: parsed.metadataJson,
      ipAddress: parsed.ipAddress ?? null,
    })
    .returning();
  if (!created) throw new Error('Falha ao registrar log de auditoria');
  return created;
}

export const AuditService = {
  recordAuditLog,
};
