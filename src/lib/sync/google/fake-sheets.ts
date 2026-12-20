/** Náhrada Google Sheets API pro testy: jen volání a tvar odpovědí, které aplikace používá. */
type Row = { userEnteredValue?: { stringValue?: string; numberValue?: number } }[];

export class FakeSheets {
  files = new Map<string, Map<number, Row[]>>();
  /** Vynutí chybový stav pro další volání. */
  failWith: number | undefined;

  handle(url: string, body: any): { status: number; json: unknown } {
    if (this.failWith) return { status: this.failWith, json: {} };
    const path = new URL(url).pathname.replace('/v4/spreadsheets', '');
    if (path === '') {
      const id = `fake-spreadsheet-id-${this.files.size + 1}`;
      this.files.set(
        id,
        new Map(body.sheets.map((s: any) => [s.properties.sheetId, s.data[0].rowData.map((r: any) => r.values)])),
      );
      return { status: 200, json: { spreadsheetId: id, spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${id}` } };
    }
    const [, id, method] = /^\/([^/:]+)(.*)$/.exec(path)!;
    const file = this.files.get(id!);
    if (!file) return { status: 404, json: {} };
    if (method === '/values:batchGetByDataFilter') {
      const valueRanges = [];
      for (const filter of body.dataFilters) {
        const { sheetId, startColumnIndex: c } = filter.gridRange;
        const sheet = file.get(sheetId);
        if (!sheet) return { status: 400, json: {} };
        const values = sheet.map((row) => {
          const v = row[c]?.userEnteredValue;
          return v ? [v.stringValue ?? v.numberValue] : [];
        });
        valueRanges.push({ valueRange: { values }, dataFilters: [filter] });
      }
      return { status: 200, json: { spreadsheetId: id, valueRanges } };
    }
    if (method === ':batchUpdate') {
      for (const { updateCells, appendCells } of body.requests) {
        if (updateCells) file.get(updateCells.start.sheetId)![updateCells.start.rowIndex] = updateCells.rows[0].values;
        if (appendCells) file.get(appendCells.sheetId)!.push(...appendCells.rows.map((r: any) => r.values));
      }
      return { status: 200, json: { replies: [] } };
    }
    return { status: 400, json: {} };
  }

  fetch = (async (url: string, init: RequestInit) => {
    const { status, json } = this.handle(url, JSON.parse(String(init.body)));
    return new Response(JSON.stringify(json), { status });
  }) as unknown as typeof fetch;

  /** Viditelný text řádků listu bez záhlaví a bez skrytého sloupce. */
  visible(id: string, sheetId: number): (string | number | undefined)[][] {
    return this.files
      .get(id)!
      .get(sheetId)!
      .slice(1)
      .map((row) => row.slice(0, -1).map((c) => c.userEnteredValue?.stringValue ?? c.userEnteredValue?.numberValue));
  }
}
