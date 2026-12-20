/**
 * Přihlášení ke Google v prohlížeči (Google Identity Services). Bez serveru platí přístup asi
 * hodinu a obnoví se jen ťuknutím: prohlížeč otevře okno Googlu pouze v reakci na uživatele.
 */
import { SyncError } from '../errors.ts';
import { GOOGLE_API_KEY, GOOGLE_CLIENT_ID, GOOGLE_PROJECT_NUMBER, GOOGLE_SCOPE } from './config.ts';

const TOKEN_KEY = 'teplousek.google.token';
const EXPIRY_MARGIN_MS = 60_000;

const google = (): any => (globalThis as any).google;
const gapi = (): any => (globalThis as any).gapi;

const scripts = new Map<string, Promise<void>>();

function loadScript(src: string): Promise<void> {
  let loading = scripts.get(src);
  if (!loading) {
    loading = new Promise<void>((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src;
      el.async = true;
      el.onload = () => resolve();
      el.onerror = () => {
        // Příště to zkusíme znovu.
        scripts.delete(src);
        el.remove();
        reject(new SyncError('offline', 'script'));
      };
      document.head.append(el);
    });
    scripts.set(src, loading);
  }
  return loading;
}

/** Musí doběhnout před ťuknutím na přihlášení, jinak prohlížeč okno zablokuje. */
export const prepareLogin = (): Promise<void> => loadScript('https://accounts.google.com/gsi/client');

/** Token držíme jen po dobu otevřené karty. */
export function currentToken(now = Date.now()): string | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? 'null');
    if (typeof saved?.token === 'string' && saved.expiresAt - EXPIRY_MARGIN_MS > now) return saved.token;
  } catch {
    // bez uloženého přihlášení
  }
  return undefined;
}

export function forgetToken(): void {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // není co mazat
  }
}

/** Otevře přihlašovací okno. Volat přímo z obsluhy ťuknutí, po `prepareLogin`. */
export function requestToken(email?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const oauth2 = google()?.accounts?.oauth2;
    if (!oauth2) return reject(new SyncError('offline', 'gsi'));
    const client = oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: GOOGLE_SCOPE,
      prompt: '',
      ...(email ? { login_hint: email } : {}),
      callback: (response: any) => {
        if (response.error || !response.access_token || !oauth2.hasGrantedAllScopes(response, GOOGLE_SCOPE)) {
          return reject(new SyncError('cancelled', response.error));
        }
        const expiresAt = Date.now() + Number(response.expires_in) * 1000;
        sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token: response.access_token, expiresAt }));
        resolve();
      },
      error_callback: (error: any) =>
        reject(new SyncError(error?.type === 'popup_failed_to_open' ? 'popup' : 'cancelled', error?.type)),
    });
    client.requestAccessToken();
  });
}

/** E-mail přihlášeného účtu, aby se Google příště neptal, který použít. Nepovinné. */
export async function accountEmail(): Promise<string | undefined> {
  const token = currentToken();
  if (!token) return undefined;
  try {
    const response = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const email = response.ok ? (await response.json())?.user?.emailAddress : undefined;
    return typeof email === 'string' ? email : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Výběr tabulky. Bez něj by aplikace k souboru, který založil někdo jiný, neměla přístup –
 * povolení platí jen pro vlastní a vybrané soubory. Vrací undefined, když uživatel výběr zavře.
 */
export async function pickSpreadsheet(fileId?: string): Promise<{ id: string; url: string } | undefined> {
  const token = currentToken();
  if (!token) throw new SyncError('login');
  await loadScript('https://apis.google.com/js/api.js');
  await new Promise<void>((resolve, reject) =>
    gapi().load('picker', { callback: resolve, onerror: () => reject(new SyncError('offline', 'picker')) }),
  );
  const picker = google().picker;
  const view = new picker.DocsView(picker.ViewId.SPREADSHEETS).setMode(picker.DocsViewMode.LIST);
  if (fileId) view.setFileIds(fileId);
  return new Promise((resolve) => {
    new picker.PickerBuilder()
      .setAppId(GOOGLE_PROJECT_NUMBER)
      .setDeveloperKey(GOOGLE_API_KEY)
      .setOAuthToken(token)
      .setLocale('cs')
      .setTitle('Vyberte „Teploušek – deník“')
      .addView(view)
      .setCallback((data: any) => {
        if (data.action === 'picked' && data.docs?.[0]) {
          resolve({ id: data.docs[0].id, url: data.docs[0].url });
        } else if (data.action === 'cancel') resolve(undefined);
      })
      .build()
      .setVisible(true);
  });
}
