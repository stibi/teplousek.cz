/**
 * Přístup ke Google API z prohlížeče. Nic z toho není tajné – hodnoty vidí každý návštěvník.
 * Zneužití brání nastavení v Google Cloud Console: klient i klíč platí jen pro
 * https://teplousek.cz a klíč jen pro Google Picker API. Client secret sem nepatří.
 */
export const GOOGLE_CLIENT_ID = '910151398328-tjlikju70d1gm0e4g9rq9f2latveu5dd.apps.googleusercontent.com';
export const GOOGLE_API_KEY = 'AIzaSyDgWowl9NrZHv5gs5v62o4KeoaKwAo3Cm4';
export const GOOGLE_PROJECT_NUMBER = '910151398328';

/** Jen soubory, které aplikace založila nebo které uživatel sám vybral. */
export const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
