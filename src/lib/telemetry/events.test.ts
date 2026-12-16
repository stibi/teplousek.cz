import { describe, expect, it } from 'vitest';
import { EVENTS, MAX_EVENT_BYTES, validateEvent } from './events.ts';

describe('kontrola událostí', () => {
  it('přijme událost ze seznamu a vrátí údaje v pořadí ze seznamu', () => {
    expect(validateEvent({ e: 'calc_result', p: '/', d: { result: 'ok', product: 'nurofen-sus' } })).toEqual({
      name: 'calc_result',
      page: '/',
      values: ['nurofen-sus', 'ok'],
    });
    expect(validateEvent({ e: 'diary_printed', p: '/denik/', d: {} })).toEqual({
      name: 'diary_printed',
      page: '/denik/',
      values: [],
    });
    expect(validateEvent({ e: 'diary_printed', p: '/denik/' })?.name).toBe('diary_printed');
  });

  it('odmítne neznámou událost i zděděné vlastnosti', () => {
    expect(validateEvent({ e: 'weight', p: '/', d: {} })).toBeNull();
    expect(validateEvent({ e: 'toString', p: '/', d: {} })).toBeNull();
    expect(validateEvent({ e: '__proto__', p: '/', d: {} })).toBeNull();
  });

  it('odmítne údaje navíc, chybějící i hodnoty mimo seznam', () => {
    expect(validateEvent({ e: 'diary_printed', p: '/', d: { name: 'Marek' } })).toBeNull();
    expect(validateEvent({ e: 'calc_result', p: '/', d: { product: 'x' } })).toBeNull();
    expect(validateEvent({ e: 'calc_result', p: '/', d: { product: 'x', result: '12.5 kg' } })).toBeNull();
    expect(validateEvent({ e: 'diary_entry_added', p: '/', d: { kind: 38.5 } })).toBeNull();
    expect(validateEvent({ e: 'calc_product', p: '/', d: { product: 'Marek 12 kg' } })).toBeNull();
    expect(validateEvent({ e: 'js_error', p: '/', d: { type: 'Unexpected "Marek"', file: 'a.js', line: '1' } })).toBeNull();
  });

  it('odmítne podivnou cestu stránky a nesmyslný tvar', () => {
    expect(validateEvent({ e: 'diary_printed', p: '/denik/?jmeno=Marek', d: {} })).toBeNull();
    expect(validateEvent({ e: 'diary_printed', p: 'https://example.com/', d: {} })).toBeNull();
    expect(validateEvent({ e: 'diary_printed', p: '/', d: [] })).toBeNull();
    expect(validateEvent(null)).toBeNull();
    expect(validateEvent('diary_printed')).toBeNull();
  });

  it('každá událost se vejde do datasetu a do limitu velikosti', () => {
    for (const [name, schema] of Object.entries(EVENTS)) {
      const keys = Object.keys(schema);
      expect(keys.length, name).toBeLessThanOrEqual(3); // blob7–blob9
      const body = JSON.stringify({ e: name, p: `/${'a'.repeat(60)}`, d: Object.fromEntries(keys.map((k) => [k, 'x'.repeat(80)])) });
      expect(body.length, name).toBeLessThanOrEqual(MAX_EVENT_BYTES);
    }
  });
});
