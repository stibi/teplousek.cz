<script lang="ts">
  import type { Sharing } from '../lib/sync/sharing.svelte.ts';

  let { sharing }: { sharing: Sharing } = $props();

  let copied = $state(false);
  const busy = $derived(sharing.connecting || !sharing.ready);

  async function sendInvite() {
    const url = sharing.inviteUrl();
    const text = 'Náš sdílený deník v Teplouškovi. Otevřete odkaz v Chrome nebo Safari.';
    try {
      if (navigator.share) await navigator.share({ title: 'Teploušek – deník', text, url });
      else {
        await navigator.clipboard.writeText(url);
        copied = true;
      }
    } catch {
      // uživatel sdílení zavřel
    }
  }

  function disconnect() {
    if (confirm('Přestat sdílet na tomto telefonu? Záznamy v něm zůstanou, jen se přestanou posílat a načítat.')) {
      sharing.disconnect();
    }
  }
</script>

<details class="sharing no-print" open={!!sharing.invite || !!sharing.choice || undefined}>
  <summary>Sdílení v rodině <span class="badge">zkoušíme</span></summary>

  {#if sharing.choice}
    <h3>V tomto telefonu už nějaké záznamy jsou</h3>
    <p>Co s nimi?</p>
    <div class="choices">
      <button type="button" class="primary" disabled={sharing.connecting} onclick={() => sharing.resolve('add')}>
        Přidat je do sdíleného deníku
      </button>
      <p class="muted">Nic se neztratí. Děti se stejným jménem spojíme.</p>
      <button
        type="button"
        disabled={sharing.connecting}
        onclick={() =>
          confirm('Záznamy v tomto telefonu nahradí sdílený deník. Pokračovat?') && sharing.resolve('replace')}
      >
        Použít jen sdílený deník
      </button>
      <p class="muted">Záznamy v tomto telefonu se smažou.</p>
      <button type="button" class="link" onclick={() => (sharing.choice = undefined)}>Zrušit</button>
    </div>
  {:else if sharing.link}
    <p>Deník se ukládá i do tabulky ve vašem Googlu. Vidí ho jen ten, komu ji nasdílíte.</p>
    <ol>
      <li>
        <a href={sharing.link.url} target="_blank" rel="noopener noreferrer">Otevřete tabulku</a> a přes tlačítko
        Sdílet přidejte druhého rodiče jako <strong>editora</strong>.
      </li>
      <li>
        Pošlete mu pozvánku do Teplouška.
        <button type="button" onclick={sendInvite}>{copied ? 'Odkaz zkopírován' : 'Poslat pozvánku'}</button>
      </li>
    </ol>
    <p class="muted">Tabulku jen čtěte. Co v ní ručně změníte, se v Teplouškovi neprojeví.</p>
    <button type="button" class="link danger-link" onclick={disconnect}>Přestat sdílet na tomto telefonu</button>
  {:else}
    <p>
      Oba rodiče uvidí stejné záznamy a Teploušek pohlídá i dávku, kterou podal ten druhý. Deník se uloží do
      tabulky ve vašem účtu Google.
    </p>
    <div class="choices">
      {#if sharing.invite}
        <button type="button" class="primary" disabled={busy} onclick={() => sharing.join()}>
          Připojit se ke sdílenému deníku
        </button>
        <p class="muted">Přihlaste se účtem Google, se kterým je tabulka sdílená, a vyberte ji.</p>
      {:else}
        <button type="button" class="primary" disabled={busy} onclick={() => sharing.create()}>
          Začít sdílet
        </button>
        <button type="button" disabled={busy} onclick={() => sharing.join()}>Připojit se k deníku druhého rodiče</button>
      {/if}
    </div>
  {/if}
  {#if sharing.connecting}<p class="muted" role="status">Chvilku strpení…</p>{/if}
  {#if sharing.message}<p class="warn" role="alert">{sharing.message}</p>{/if}
</details>

<style>
  .sharing {
    margin: 20px 2px 0;
  }
  summary {
    cursor: pointer;
    font-weight: 700;
    padding: 8px 0;
    color: var(--muted);
  }
  h3 {
    margin: 8px 0 4px;
  }
  .badge {
    margin-left: 4px;
    padding: 1px 8px;
    border-radius: 999px;
    background: var(--surface-2);
    font-size: 0.78rem;
  }
  .choices {
    display: grid;
    gap: 8px;
  }
  .choices p {
    margin: 0 0 8px;
    font-size: 0.92rem;
  }
  ol {
    padding-left: 1.3em;
  }
  li {
    margin-bottom: 12px;
  }
  li button {
    display: block;
    margin-top: 8px;
  }
</style>
