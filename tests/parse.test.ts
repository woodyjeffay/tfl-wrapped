import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readCsv } from '../src/parse/csv';
import { MAX_ROWS, describeJourney, parseDate, parseFiles, parseMoney } from '../src/parse';
import { normaliseStation } from '../src/parse/stations';

const fixture = (name: string) => ({
  name,
  text: readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'),
});
const sep = fixture('contactless-2026-09.csv');
const oct = fixture('contactless-2026-10.csv');
const nov = fixture('contactless-2026-11.csv');

describe('readCsv', () => {
  it('reads quoted fields that contain commas, and CRLF line ends', () => {
    expect(readCsv('a,b\r\n1,"x, y"\r\n')).toEqual([
      ['a', 'b'],
      ['1', 'x, y'],
    ]);
  });
  it('handles doubled quotes, a BOM, and a missing final newline', () => {
    expect(readCsv('﻿a\n"say ""hi"""')).toEqual([['a'], ['say "hi"']]);
  });
});

describe('small readers', () => {
  it('parses the date styles TfL has used', () => {
    expect(parseDate('03/11/2026')).toBe('2026-11-03');
    expect(parseDate('03-Nov-2026')).toBe('2026-11-03');
    expect(parseDate('3 November 2026')).toBe('2026-11-03');
    expect(parseDate('31/02/2026')).toBeUndefined();
    expect(parseDate('yesterday')).toBeUndefined();
  });
  it('parses money to pence', () => {
    expect(parseMoney('-3.60')).toBe(-360);
    expect(parseMoney('£1.75')).toBe(175);
    expect(parseMoney('')).toBe(0);
    expect(parseMoney('n/a')).toBeUndefined();
  });
  it('strips operator suffixes and matches aliases', () => {
    expect(normaliseStation('London Bridge (London Underground)')).toBe('London Bridge');
    expect(normaliseStation('Stratford [London Underground]')).toBe('Stratford');
    expect(normaliseStation('Kings Cross St Pancras (Underground)')).toBe('King’s Cross St Pancras');
    expect(normaliseStation('Custom House (Elizabeth line)')).toBe('Custom House');
    expect(normaliseStation('St Pauls')).toBe('St Paul’s');
    expect(normaliseStation("St James's Park")).toBe('St James’s Park');
    expect(normaliseStation('Kensington (Olympia)')).toBe('Kensington (Olympia)');
    expect(normaliseStation('Somewhere New')).toBe('Somewhere New');
  });
  it('recognises the kinds of row', () => {
    expect(describeJourney('Bus Journey, Route N15')).toMatchObject({ kind: 'bus', route: 'N15' });
    expect(describeJourney('Bank to Angel')).toMatchObject({ kind: 'rail', from: 'Bank', to: 'Angel', incomplete: false });
    expect(describeJourney('Unknown to Bank')).toMatchObject({ kind: 'rail', from: undefined, incomplete: true });
    expect(describeJourney('Bank to [No touch-out]')).toMatchObject({ kind: 'rail', to: undefined, incomplete: true });
    expect(describeJourney('Auto top-up, Bank')).toMatchObject({ kind: 'topup' });
    expect(describeJourney('Oyster refund')).toMatchObject({ kind: 'refund' });
    expect(describeJourney('Season ticket added')).toMatchObject({ kind: 'other', unrecognised: true });
  });
});

describe('contactless exports (scrubbed real samples)', () => {
  it('reads every row of each month with no issues', () => {
    const result = parseFiles([sep, oct, nov]);
    expect(result.issues).toEqual([]);
    expect(result.files.map((f) => [f.format, f.rows])).toEqual([
      ['contactless', 2],
      ['contactless', 16],
      ['contactless', 58],
    ]);
    expect(result.rows).toHaveLength(76);
    expect(result.duplicates).toBe(0);
  });

  it('keeps the charges exactly as given', () => {
    const total = (f: typeof sep) => parseFiles([f]).rows.reduce((s, r) => s + r.amount, 0);
    expect(total(sep)).toBe(820);
    expect(total(oct)).toBe(5225);
    expect(total(nov)).toBe(17680);
  });

  it('recognises the bus journey, which has one time and no destination', () => {
    const bus = parseFiles([oct]).rows.filter((r) => r.kind === 'bus');
    expect(bus).toHaveLength(1);
    expect(bus[0]).toMatchObject({ route: 'N15', amount: 175, to: undefined, end: undefined });
  });

  it('flags the incomplete journey and keeps its maximum fare', () => {
    const [first] = parseFiles([sep]).rows;
    expect(first).toMatchObject({ kind: 'rail', incomplete: true, from: undefined, amount: 490, start: undefined });
    expect(first.to).toBe('Luton Airport Parkway DART');
    expect(first.note).toMatch(/maximum fare/);
  });

  it('reads capped journeys, including free ones', () => {
    const rows = parseFiles([nov]).rows;
    expect(rows.filter((r) => r.capped)).toHaveLength(10);
    expect(rows.filter((r) => r.capped && r.amount === 0)).toHaveLength(3);
  });

  it('normalises station names', () => {
    const names = new Set(parseFiles([nov]).rows.flatMap((r) => [r.from, r.to]));
    expect(names.has('King’s Cross St Pancras')).toBe(true);
    expect([...names].some((n) => n && /[[(].*(underground|elizabeth)/i.test(n))).toBe(false);
  });
});

describe('merging files', () => {
  it('drops rows repeated across overlapping files', () => {
    const result = parseFiles([oct, { ...oct, name: 'copy.csv' }, nov]);
    expect(result.rows).toHaveLength(74);
    expect(result.duplicates).toBe(16);
  });

  it('keeps honest repeats inside one file', () => {
    const text = 'Date,Time,Journey,Charge (GBP),Capped,Notes\n' + '01/05/2026,09:00,"Bus Journey, Route 25",-1.75,N,\n'.repeat(2);
    const result = parseFiles([
      { name: 'a.csv', text },
      { name: 'b.csv', text },
    ]);
    expect(result.rows).toHaveLength(2);
    expect(result.duplicates).toBe(2);
  });

  it('reports rows it cannot read instead of dropping them silently', () => {
    const text = [
      'Date,Time,Journey,Charge (GBP),Capped,Notes',
      'not a date,09:00 - 09:10,Bank to Angel,-3.10,N,',
      '02/05/2026,09:00 - 09:10,Bank to Angel,lots,N,',
      '03/05/2026,09:00 - 09:10,Bank to Angel,-3.10,N,',
      '04/05/2026,,Something odd,-1.00,N,',
      '',
    ].join('\r\n');
    const result = parseFiles([{ name: 'odd.csv', text }]);
    expect(result.rows).toHaveLength(2);
    expect(result.issues.map((i) => i.line)).toEqual([2, 3, 5]);
    expect(result.rows.find((r) => r.kind === 'other')?.amount).toBe(100);
  });

  it('says so when a file is not a journey history', () => {
    const result = parseFiles([{ name: 'bank.csv', text: 'Posted,Payee,Amount\n1,2,3\n' }]);
    expect(result.rows).toHaveLength(0);
    expect(result.files[0].format).toBe('unknown');
    expect(result.issues).toHaveLength(1);
  });

  it('treats a refund as money back', () => {
    const text = 'Date,Time,Journey,Charge (GBP),Capped,Notes\n05/05/2026,,Refund,3.10,N,\n';
    expect(parseFiles([{ name: 'r.csv', text }]).rows[0]).toMatchObject({ kind: 'refund', amount: -310 });
  });
});

describe('Oyster statements (historical layout, no real sample yet)', () => {
  const text = [
    'Date,Start Time,End Time,Journey/Action,Charge,Credit,Balance,Note',
    '03-Nov-2026,08:15,08:40,Stratford [London Underground] to Bank,3.60,,16.40,',
    '03-Nov-2026,07:50,,"Auto top-up, Stratford",,20.00,20.00,',
    '04-Nov-2026,09:02,,"Bus journey, route 25",1.75,,14.65,',
    '05-Nov-2026,18:00,,Bank to [No touch-out],9.40,,5.25,"We are not able to show where you touched out during this journey."',
    '06-Nov-2026,,,Oyster refund,,9.40,14.65,',
    '',
  ].join('\n');

  it('reads journeys, top-ups, refunds, and incomplete journeys', () => {
    const result = parseFiles([{ name: 'oyster.csv', text }]);
    expect(result.files[0]).toMatchObject({ format: 'oyster', rows: 5 });
    expect(result.rows.map((r) => r.kind)).toEqual(['rail', 'topup', 'bus', 'rail', 'refund']);
    expect(result.rows[0]).toMatchObject({ from: 'Stratford', to: 'Bank', amount: 360 });
    expect(result.rows[3]).toMatchObject({ incomplete: true, to: undefined });
    // Top-ups are not spending; the refund cancels the maximum fare.
    expect(result.rows.reduce((s, r) => s + r.amount, 0)).toBe(360 + 175);
  });
});

describe('hostile or broken input', () => {
  const header = 'Date,Time,Journey,Charge (GBP),Capped,Notes';

  it('rejects dates outside any plausible TfL history', () => {
    expect(parseDate('01/01/0001')).toBeUndefined();
    expect(parseDate('01/01/9999')).toBeUndefined();
    const result = parseFiles([{ name: 'a.csv', text: `${header}\n01/01/0001,09:00,Bank to Angel,-3.10,N,\n01/01/9999,09:00,Bank to Angel,-3.10,N,\n` }]);
    expect(result.rows).toHaveLength(0);
    expect(result.issues).toHaveLength(2);
  });

  it('treats headings named after object internals as ordinary columns', () => {
    const text = 'Date,Time,Journey,Charge (GBP),constructor,__proto__\n03/05/2026,09:00 - 09:10,Bank to Angel,-3.10,x,y\n';
    expect(parseFiles([{ name: 'a.csv', text }]).rows).toHaveLength(1);
  });

  it('keeps markup in a file as plain text', () => {
    const text = `${header}\n03/05/2026,09:00 - 09:10,<img src=x onerror=alert(1)> to Angel,-3.10,N,\n`;
    expect(parseFiles([{ name: 'a.csv', text }]).rows[0].from).toBe('<img src=x onerror=alert(1)>');
  });

  it('stops at the row limit and says so', () => {
    const text = `${header}\n` + '03/05/2026,09:00,"Bus Journey, Route 25",-1.75,N,\n'.repeat(MAX_ROWS + 5);
    const result = parseFiles([{ name: 'big.csv', text }]);
    expect(result.rows).toHaveLength(MAX_ROWS);
    expect(result.issues.at(-1)?.reason).toMatch(/stopped reading/);
  });

  it('copes with empty and binary-looking files', () => {
    expect(parseFiles([{ name: 'empty.csv', text: '' }]).rows).toHaveLength(0);
    expect(parseFiles([{ name: 'bin.csv', text: '\u0000\u0001PK\u0003\u0004"unterminated' }]).rows).toHaveLength(0);
    expect(parseFiles([]).rows).toHaveLength(0);
  });
});
