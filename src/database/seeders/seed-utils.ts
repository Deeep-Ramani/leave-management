/**
 * `noUncheckedIndexedAccess` (tsconfig) makes `record[key]` type as `string | undefined`
 * even though these `Record<string, string>` id maps are always fully populated by the
 * earlier seeder that built them — this asserts that invariant instead of quietly
 * threading `undefined` through a Prisma call that requires a real id.
 */
export const requireId = (ids: Record<string, string>, key: string): string => {
  const id = ids[key];
  if (!id) {
    throw new Error(`Seeder ordering bug: no id recorded for "${key}"`);
  }
  return id;
};
