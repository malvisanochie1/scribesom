import { build, type Plugin } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

/** Long texts travel compressed, because the host limits the size of a function. */
const compressedText: Plugin = {
  name: 'compressed-text',
  setup({ onLoad }) {
    onLoad({ filter: /\.txt$/ }, async ({ path: file }) => {
      const packed = gzipSync(await readFile(file), { level: 9 }).toString('base64');
      return { contents: `export default ${JSON.stringify(packed)}`, loader: 'js' };
    });
  },
};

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
    plugins: [compressedText],
    alias: { '@shared': path('../../shared/src'), zod: path('../node_modules/zod/index.js') },
  });
  return outputFiles[0].text;
}
