import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

/** Packs a server function and everything it uses into one file. */
export async function bundle(entry: string): Promise<string> {
  const { outputFiles } = await build({
    entryPoints: [path(`../${entry}`)],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    target: 'es2023',
    minifySyntax: true,
    loader: { '.txt': 'text' },
    alias: { '@shared': path('../../shared/src'), zod: path('../node_modules/zod/index.js') },
  });
  return outputFiles[0].text;
}
