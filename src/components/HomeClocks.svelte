<script lang="ts">
  import { onMount } from 'svelte';
  import { DAY } from '../lib/domain/schedule.ts';
  import type { DoseEvent } from '../lib/domain/types.ts';
  import { childEntries, localStore, type DiaryState } from '../lib/diary/store.ts';
  import DoseClock from './DoseClock.svelte';

  /**
   * Na úvodní stránce: hodiny pro každé dítě, kterému byl za posledních 24 hodin podán lék.
   * Starší dávky už další podání neomezují, takže hodiny pak zmizí.
   */
  let diary = $state<DiaryState | null>(null);

  onMount(() => {
    const load = () => (diary = localStore.load());
    load();
    // Deník otevřený v jiné záložce mohl mezitím přidat dávku.
    const onVisible = () => document.visibilityState === 'visible' && load();
    window.addEventListener('storage', load);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('storage', load);
      document.removeEventListener('visibilitychange', onVisible);
    };
  });

  const children = $derived.by(() => {
    if (!diary) return [];
    const now = Date.now();
    const state = diary;
    return state.children.flatMap((child) => {
      const doses: DoseEvent[] = childEntries(state, child.id).flatMap((e) =>
        e.dose ? [{ at: e.at, substance: e.dose.substance, mg: e.dose.mg }] : [],
      );
      const recent = doses.some((d) => d.at <= now && d.at > now - DAY);
      return recent ? [{ child, doses }] : [];
    });
  });
</script>

{#if children.length > 0}
  <div class="clocks">
    {#each children as { child, doses } (child.id)}
      <div class="card">
        <DoseClock compact {doses} weightKg={child.weightKg} name={child.name} href={`/denik/?dite=${encodeURIComponent(child.id)}`} />
      </div>
    {/each}
  </div>
{/if}

<style>
  .clocks {
    display: grid;
    gap: 12px;
    margin-bottom: 20px;
  }
  .card {
    margin: 0;
    padding: 14px 16px;
  }
</style>
