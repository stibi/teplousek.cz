// Nativní binárka Astro kompilátoru (@astrojs/compiler-binding-linux-x64-gnu) vyžaduje AVX2
// a na starších x86 CPU padá s "Illegal instruction". Na takovém stroji ji odpojíme,
// loader pak sám použije WASM variantu (viz supportedArchitectures v pnpm-workspace.yaml).
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

if (process.platform === 'linux' && process.arch === 'x64') {
  const cpuinfo = existsSync('/proc/cpuinfo') ? readFileSync('/proc/cpuinfo', 'utf8') : '';
  const flags = /^flags\s*:(.*)$/m.exec(cpuinfo)?.[1] ?? '';
  if (flags && !/\bavx2\b/.test(flags)) {
    const store = join(import.meta.dirname, '..', 'node_modules', '.pnpm');
    const dirs = existsSync(store) ? readdirSync(store) : [];
    for (const dir of dirs.filter((d) => d.startsWith('@astrojs+compiler-binding-linux-x64-gnu@'))) {
      rmSync(join(store, dir), { recursive: true, force: true });
      console.log('[teplousek] CPU bez AVX2: Astro kompilátor poběží ve WASM variantě.');
    }
  }
}
