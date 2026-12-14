import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

/**
 * Novinky pro návštěvníky: jeden soubor na záznam, `src/content/novinky/RRRR-MM-DD-popis.md`.
 * Jeden soubor na záznam = souběžné větve si nekonfliktují.
 */
const novinky = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/novinky' }),
  schema: z.object({
    date: z.coerce.date(),
    title: z.string().min(1),
  }),
});

export const collections = { novinky };
