/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-cross-module-internals',
      severity: 'error',
      comment:
        "Reach another module only through its service or routes — never another module's controller or " +
        "validation schema, which are that module's private presentation layer. (Cross-module data access " +
        'through the shared Prisma client is fine: this repo has no repository layer.)',
      from: { path: '^src/modules/([^/]+)/' },
      to: { path: '^src/modules/(?!$1/)[^/]+/.*\\.(controller|validation)(\\.v2)?\\.ts$' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsConfig: { fileName: 'tsconfig.json' },
  },
};
