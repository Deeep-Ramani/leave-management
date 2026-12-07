/**
 * Every test run wipes tables. This guard makes sure that can only ever happen on a
 * database (or schema) whose name ends with "_test" — never on dev or production data.
 */
export function assertTestDatabaseSafety(): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error(
      `Unsafe test execution blocked: NODE_ENV must be "test", received "${process.env.NODE_ENV ?? 'undefined'}".`,
    );
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('Unsafe test execution blocked: DATABASE_URL is not configured.');
  }

  const url = new URL(databaseUrl);
  const databaseName = url.pathname.replace(/^\/+/, '');
  const schema = url.searchParams.get('schema') ?? 'public';

  if (!databaseName.endsWith('_test') && !schema.endsWith('_test')) {
    throw new Error(
      `Unsafe test execution blocked: database "${databaseName}" (schema "${schema}") is not a test database. ` +
        'The database or schema name must end with "_test".',
    );
  }
}
