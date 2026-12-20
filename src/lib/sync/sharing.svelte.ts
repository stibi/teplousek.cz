/** Sdílení deníku v rodině: připojení k tabulce a synchronizace, dokud je deník otevřený. */
import { joinMerging, joinReplacing, publishTo, syncOnce, type LocalReplica, type SyncProvider } from './engine.ts';
import { SyncError, type SyncErrorKind } from './errors.ts';
import {
  accountEmail,
  currentToken,
  forgetToken,
  pickSpreadsheet,
  prepareLogin,
  requestToken,
} from './google/auth.ts';
import { createSpreadsheet, sheetsProvider } from './google/sheets.ts';
import { pending } from './records.ts';

const LINK_KEY = 'teplousek.sdileni.v1';
/** Dokud Google aplikaci neschválí, vidí sdílení jen ten, kdo dostal odkaz. */
const PREVIEW_KEY = 'teplousek.sdileni.nahled';
const POLL_MS = 30_000;
const SAVE_DELAY_MS = 1_000;
/** Po této době bez načtení už deník nemusí vidět dávky z druhého telefonu. */
const FRESH_MS = 2 * 60_000;
const FILE_ID = /^[\w-]{20,100}$/;

interface Link {
  provider: 'google';
  id: string;
  url: string;
  email?: string;
}

const MESSAGES: Record<SyncErrorKind, string> = {
  login: 'Přihlášení vypršelo. Přihlaste se prosím znovu.',
  cancelled: 'Přihlášení se nedokončilo. Zkuste to prosím znovu a povolte Teplouškovi přístup k jeho tabulce.',
  popup: 'Prohlížeč nedovolil otevřít okno Googlu. Povolte vyskakovací okna, nebo otevřete stránku v Chrome či Safari.',
  access: 'Tabulka není dostupná. Možná ji někdo smazal, nebo ji s vámi přestal sdílet.',
  format: 'Tohle není deník z Teplouška. Vyberte tabulku „Teploušek – deník“.',
  offline: 'Nepodařilo se spojit s Googlem. Zkontrolujte prosím připojení.',
  service: 'Google teď neodpovídá. Zkuste to prosím za chvíli.',
};

function readJson(key: string): any {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

export class Sharing {
  /** Nabízí se sdílení v tomto prohlížeči? */
  available = $state(false);
  link = $state<Link | undefined>();
  /** Poslední kolo: nic, probíhá, v pořádku, nebo důvod selhání. */
  status = $state<'idle' | 'ok' | SyncErrorKind>('idle');
  syncing = $state(false);
  /** Běží připojování (založení, výběr tabulky). */
  connecting = $state(false);
  /** Přihlašovací skript je načtený, okno půjde otevřít. */
  ready = $state(false);
  lastSyncAt = $state<number | undefined>();
  message = $state('');
  /** Tabulka z pozvánky. */
  invite = $state<string | undefined>();
  /** Vybraná tabulka čeká na rozhodnutí, co s daty v tomto telefonu. */
  choice = $state<Link | undefined>();

  private readonly local: LocalReplica;
  private readonly hasData: () => boolean;
  private again = false;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(local: LocalReplica, hasData: () => boolean) {
    this.local = local;
    this.hasData = hasData;
  }

  /** Vidí tento telefon zápisy ostatních? Když ne, rada o další dávce může být neúplná. */
  isFresh(now: number): boolean {
    return this.status === 'ok' && this.lastSyncAt !== undefined && now - this.lastSyncAt < FRESH_MS;
  }

  start(params: URLSearchParams): () => void {
    const invited = params.get('sdileny');
    const preview = readJson(PREVIEW_KEY);
    if (invited && FILE_ID.test(invited)) this.invite = invited;
    else if (typeof preview?.invite === 'string') this.invite = preview.invite;
    const saved = readJson(LINK_KEY);
    if (saved?.provider === 'google' && FILE_ID.test(saved.id)) this.link = saved;
    this.available = !!this.link || !!this.invite || preview !== null || params.has('sdileni');
    if (!this.available) return () => {};
    this.saveInvite();

    void this.prepare();
    this.lastSyncAt = this.link ? this.local.read().meta.lastSyncAt : undefined;
    void this.sync();

    const onVisible = () => {
      if (document.visibilityState === 'visible') void this.sync();
    };
    const onOnline = () => {
      void this.prepare();
      void this.sync();
    };
    const timer = setInterval(onVisible, POLL_MS);
    document.addEventListener('visibilitychange', onVisible);
    addEventListener('online', onOnline);
    return () => {
      clearInterval(timer);
      clearTimeout(this.saveTimer);
      document.removeEventListener('visibilitychange', onVisible);
      removeEventListener('online', onOnline);
    };
  }

  /** Zavolat po každém uložení deníku; odešle jen skutečné změny. */
  saved(): void {
    if (!this.link) return;
    const { state, meta } = this.local.read();
    if (pending(state, meta).length === 0) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.sync(), SAVE_DELAY_MS);
  }

  async sync(): Promise<void> {
    if (!this.link || this.connecting) return;
    if (this.syncing) {
      this.again = true;
      return;
    }
    if (!currentToken()) {
      this.status = 'login';
      return;
    }
    const { id } = this.link;
    this.syncing = true;
    try {
      await this.exclusively(async () => {
        await syncOnce(this.provider(id), this.local, Date.now);
        this.done();
      });
    } catch (error) {
      this.status = this.kindOf(error);
    } finally {
      this.syncing = false;
    }
    if (this.again) {
      this.again = false;
      void this.sync();
    }
  }

  /** Obnoví přihlášení. Volat přímo z ťuknutí. */
  async login(): Promise<void> {
    this.message = '';
    try {
      await requestToken(this.link?.email);
      await this.sync();
    } catch (error) {
      this.message = MESSAGES[this.kindOf(error)];
    }
  }

  /** Založí nový sdílený deník z dat v tomto telefonu. Volat přímo z ťuknutí. */
  create(): Promise<void> {
    return this.connect(async () => {
      const file = await createSpreadsheet({ token: currentToken });
      // Připojit hned: kdyby další krok selhal, tabulka se nezaloží podruhé.
      await this.attach({ provider: 'google', ...file });
      await this.exclusively(() => publishTo(this.provider(file.id), this.local, Date.now), true);
      this.done();
    });
  }

  /** Vybere deník, který sdílí někdo jiný. Volat přímo z ťuknutí. */
  join(): Promise<void> {
    return this.connect(async () => {
      const file = await pickSpreadsheet(this.invite);
      if (!file) return;
      const link: Link = { provider: 'google', ...file };
      // Ověří přístup a formát dřív, než se na cokoli zeptáme.
      await this.provider(link.id).pull();
      if (this.hasData()) this.choice = link;
      else await this.finish(link, 'replace');
    });
  }

  /** Co s daty, která už v telefonu jsou. */
  resolve(how: 'replace' | 'add'): Promise<void> {
    const link = this.choice;
    if (!link) return Promise.resolve();
    return this.connect(() => this.finish(link, how));
  }

  disconnect(): void {
    localStorage.removeItem(LINK_KEY);
    forgetToken();
    clearTimeout(this.saveTimer);
    this.link = undefined;
    this.status = 'idle';
    this.lastSyncAt = undefined;
    this.message = '';
  }

  inviteUrl(): string {
    return `${location.origin}/denik/?sdileny=${this.link?.id ?? ''}`;
  }

  private async finish(link: Link, how: 'replace' | 'add'): Promise<void> {
    const join = how === 'replace' ? joinReplacing : joinMerging;
    await this.exclusively(() => join(this.provider(link.id), this.local, Date.now), true);
    await this.attach(link);
    this.choice = undefined;
    this.invite = undefined;
    this.saveInvite();
    this.done();
  }

  private async connect(action: () => Promise<void>): Promise<void> {
    if (this.connecting) return;
    this.message = '';
    try {
      // Okno Googlu se musí otevřít ještě v rámci ťuknutí, proto před ním nesmí být await.
      if (!currentToken()) await requestToken();
      this.connecting = true;
      await action();
    } catch (error) {
      this.message = MESSAGES[this.kindOf(error)];
    } finally {
      this.connecting = false;
    }
  }

  private async attach(link: Link): Promise<void> {
    const email = await accountEmail();
    this.link = email ? { ...link, email } : link;
    localStorage.setItem(LINK_KEY, JSON.stringify(this.link));
  }

  private provider(id: string): SyncProvider {
    return sheetsProvider(id, { token: currentToken });
  }

  private done(): void {
    this.status = 'ok';
    this.lastSyncAt = Date.now();
  }

  private async prepare(): Promise<void> {
    try {
      await prepareLogin();
      this.ready = true;
    } catch {
      this.ready = false;
    }
  }

  /** Dvě karty jednoho prohlížeče nesynchronizují zároveň. */
  private async exclusively(action: () => Promise<unknown>, wait = false): Promise<void> {
    if (!navigator.locks) return void (await action());
    await navigator.locks.request('teplousek-sync', { ifAvailable: !wait }, async (lock) => {
      if (lock) await action();
    });
  }

  private saveInvite(): void {
    try {
      localStorage.setItem(PREVIEW_KEY, JSON.stringify(this.invite ? { invite: this.invite } : {}));
    } catch {
      // bez úložiště sdílení stejně nefunguje
    }
  }

  private kindOf(error: unknown): SyncErrorKind {
    if (error instanceof SyncError) {
      if (error.kind === 'login') forgetToken();
      return error.kind;
    }
    console.error(error);
    return 'service';
  }
}
