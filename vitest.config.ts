// Use Vite's built-in resolver for the path aliases in tsconfig.json.
module.exports = {
  resolve: { tsconfigPaths: true },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    globals: true,
  },
} satisfies import('vitest/config').ViteUserConfigExport
