// For tests only: stands in for the Worker runtime's `cloudflare:workers`
// module (vitest.config.ts points that name here), so modules that read the
// Worker's settings (lib/worker-env.ts) can be tested. A test sets the settings
// it needs on `env`.
export const env: Record<string, unknown> = {};
