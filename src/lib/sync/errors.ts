export type SyncErrorKind =
  /** Chybí platné přihlášení. */
  | 'login'
  /** Uživatel okno zavřel nebo přístup nepovolil. */
  | 'cancelled'
  /** Prohlížeč nedovolil otevřít přihlašovací okno. */
  | 'popup'
  /** Soubor není dostupný: smazaný nebo nesdílený. */
  | 'access'
  /** Soubor není deník Teplouška. */
  | 'format'
  /** Bez připojení. */
  | 'offline'
  /** Dočasná chyba služby. */
  | 'service';

export class SyncError extends Error {
  readonly kind: SyncErrorKind;
  constructor(kind: SyncErrorKind, detail = '') {
    super(detail ? `${kind}: ${detail}` : kind);
    this.name = 'SyncError';
    this.kind = kind;
  }
}
