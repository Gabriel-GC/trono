import { randomBytes, randomUUID } from 'node:crypto';
import { account, and, eq, session, user, type Database, type Transaction } from '@trono/database';
import type { PlatformRole, UserScope } from '@trono/shared';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { badRequest, conflict } from '../errors.js';
import { AuditService } from './audit.js';

export function generateTemporaryPassword(prefix = 'Trono'): string {
  const token = randomBytes(6).toString('base64url').replace(/[^a-zA-Z0-9]/g, '');
  return `${prefix}@${token.slice(0, 6)}9`;
}

export async function createCredentialUser(
  tx: Transaction,
  input: {
    name: string;
    email: string;
    password: string;
    scope: UserScope;
    platformRole: PlatformRole | null;
    mustChangePassword: boolean;
  },
) {
  const [existing] = await tx
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, input.email))
    .limit(1);
  if (existing) {
    throw conflict('Já existe um usuário cadastrado com este e-mail');
  }

  const userId = randomUUID();
  const passwordHash = await hashPassword(input.password);

  const [createdUser] = await tx
    .insert(user)
    .values({
      id: userId,
      name: input.name,
      email: input.email,
      emailVerified: true,
      scope: input.scope,
      platformRole: input.platformRole,
      mustChangePassword: input.mustChangePassword,
      isActive: true,
    })
    .returning();

  if (!createdUser) throw new Error('Falha ao criar usuário');

  await tx.insert(account).values({
    id: randomUUID(),
    accountId: userId,
    providerId: 'credential',
    userId,
    password: passwordHash,
  });

  return createdUser;
}

export async function resetCredentialPassword(
  tx: Transaction,
  targetUserId: string,
  newPassword: string,
) {
  const passwordHash = await hashPassword(newPassword);

  const updatedAccounts = await tx
    .update(account)
    .set({ password: passwordHash })
    .where(and(eq(account.userId, targetUserId), eq(account.providerId, 'credential')))
    .returning({ id: account.id });

  if (updatedAccounts.length === 0) {
    await tx.insert(account).values({
      id: randomUUID(),
      accountId: targetUserId,
      providerId: 'credential',
      userId: targetUserId,
      password: passwordHash,
    });
  }

  await tx.update(user).set({ mustChangePassword: true }).where(eq(user.id, targetUserId));
  await tx.delete(session).where(eq(session.userId, targetUserId));
}

export async function changeUserPassword(
  db: Database,
  input: {
    userId: string;
    email: string;
    scope: UserScope;
    wasForced: boolean;
    currentPassword: string;
    newPassword: string;
    ipAddress?: string;
  },
): Promise<void> {
  if (input.currentPassword === input.newPassword) {
    throw badRequest('A nova senha deve ser diferente da senha atual');
  }

  const [cred] = await db
    .select({ id: account.id, password: account.password })
    .from(account)
    .where(and(eq(account.userId, input.userId), eq(account.providerId, 'credential')))
    .limit(1);

  if (!cred?.password) {
    throw badRequest('Conta sem senha local cadastrada');
  }

  const valid = await verifyPassword({ hash: cred.password, password: input.currentPassword });
  if (!valid) {
    throw badRequest('Senha atual incorreta');
  }

  const nextHash = await hashPassword(input.newPassword);

  await db.transaction(async (tx) => {
    const updated = await tx
      .update(account)
      .set({ password: nextHash })
      .where(eq(account.id, cred.id))
      .returning({ id: account.id });

    if (updated.length === 0) {
      await tx.insert(account).values({
        id: randomUUID(),
        accountId: input.userId,
        providerId: 'credential',
        userId: input.userId,
        password: nextHash,
      });
    }

    await tx.update(user).set({ mustChangePassword: false }).where(eq(user.id, input.userId));

    await AuditService.recordAuditLog(tx, {
      actorUserId: input.userId,
      actorScope: input.scope === 'PLATFORM' ? 'PLATFORM' : 'TENANT',
      action: 'USER_PASSWORD_CHANGED',
      metadataJson: { email: input.email, wasForced: input.wasForced },
      ipAddress: input.ipAddress ?? null,
    });
  });
}

export const CredentialService = {
  generateTemporaryPassword,
  createCredentialUser,
  resetCredentialPassword,
  changeUserPassword,
};
