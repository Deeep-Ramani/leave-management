/**
 * Prisma has no per-query field exclusion like Mongoose's `select: false`, so
 * every query that reads a full user row gets `password`/`tokenVersion` back
 * whether it needs them or not. This is the one place that strips them
 * before a user object leaves the service layer — the equivalent of the
 * Mongoose boilerplate's `toJSON` transform, just explicit instead of implicit.
 *
 * Also drops `roleId`: every caller of this helper `include`s the `role`
 * relation, so the scalar foreign key would otherwise sit redundantly next to
 * the populated `role` object. `departmentId` is left alone — some callers
 * (login/register) don't include `department`, so it's the only department
 * information present on those responses.
 */
export const toSafeUser = <T extends { password: string; tokenVersion: number; roleId: string }>(
  user: T,
) => {
  const { password: _password, tokenVersion: _tokenVersion, roleId: _roleId, ...safeUser } = user;
  return safeUser;
};
