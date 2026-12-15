// Types for build.mjs, so the tests that build the app are type-checked (QA 2026-12-09 M23).
export function buildApp(options?: { minify?: boolean; out?: string }): Promise<{ bytes: number; workerBytes: number; appInputs: string[]; inputs: string[] }>;
export function styleText(): string;
