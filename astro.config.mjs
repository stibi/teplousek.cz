// @ts-check
import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';

export default defineConfig({
  site: 'https://teplousek.cz',
  trailingSlash: 'always',
  integrations: [svelte()],
  devToolbar: { enabled: false },
});
