<script lang="ts">
  import { formatTime, formatDay } from '../lib/format.ts';
  import type { Sharing } from '../lib/sync/sharing.svelte.ts';

  let { sharing, now }: { sharing: Sharing; now: number } = $props();

  const fresh = $derived(sharing.isFresh(now));
  const last = $derived.by(() => {
    const at = sharing.lastSyncAt;
    if (at === undefined) return '';
    const today = formatDay(at) === formatDay(now);
    return today ? formatTime(at) : `${formatDay(at)} ${formatTime(at)}`;
  });
</script>

{#if fresh}
  <p class="muted shared no-print">✓ Sdílený deník, načteno {last}</p>
{:else}
  <div class="stale no-print" role="status">
    {#if sharing.syncing}
      <p>Načítám zápisy z ostatních telefonů…</p>
    {:else}
      <p>
        <strong>Dávky zapsané na jiném telefonu tu mohou chybět.</strong>
        {#if sharing.status === 'offline'}Nejste připojeni k internetu.{/if}
        {#if sharing.status === 'access' || sharing.status === 'format'}Sdílená tabulka není dostupná.{/if}
        {#if last}Naposledy načteno: {last}.{/if}
      </p>
      {#if sharing.status === 'login'}
        <button type="button" class="primary" disabled={!sharing.ready} onclick={() => sharing.login()}>
          Načíst z Googlu
        </button>
      {:else}
        <button type="button" onclick={() => sharing.sync()}>Zkusit znovu</button>
      {/if}
    {/if}
    {#if sharing.message}<p>{sharing.message}</p>{/if}
  </div>
{/if}

<style>
  .shared {
    margin: 0 0 10px 2px;
    font-size: 0.9rem;
  }
  .stale {
    margin: 0 0 14px;
    padding: 12px 14px;
    border-radius: 14px;
    background: var(--warn-soft);
  }
  .stale p {
    margin: 0;
  }
  .stale button {
    margin-top: 10px;
  }
  .stale button + p {
    margin-top: 10px;
  }
</style>
