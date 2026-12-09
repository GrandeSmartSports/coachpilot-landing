// Node 24 runs the edge functions' TypeScript files directly (types stripped, nothing compiled). The repo's root
// package.json says "commonjs", so this hook tells Node that the files under supabase/functions/ are ES modules.
// Import this module first, then import the .ts files: fs/tests/router.test.mjs, scripts/fs-preview.mjs.
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

registerHooks({
  load(url, context, nextLoad) {
    if (url.startsWith('file:') && url.endsWith('.ts') && url.includes('/supabase/functions/')) {
      return { format: 'module-typescript', source: readFileSync(fileURLToPath(url), 'utf8'), shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

export const FUNCTIONS = new URL('../../supabase/functions/', import.meta.url);
export const loadFunction = (path) => import(new URL(path, FUNCTIONS).href);
