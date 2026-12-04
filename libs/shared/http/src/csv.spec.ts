import { describe, expect, it } from 'vitest';
import { toCsv } from './csv.js';

describe('toCsv', () => {
  it('writes a CSV a spreadsheet opens: BOM, CRLF, quoting, empty nulls', () => {
    expect(
      toCsv(
        ['id', 'name', 'amount', 'active', 'note'],
        [
          ['org_1', 'Acme, Inc.', 2900, true, null],
          ['org_2', 'Say "hi"', -500, false, 'two\nlines'],
        ],
      ),
    ).toBe(
      '﻿id,name,amount,active,note\r\n' +
        'org_1,"Acme, Inc.",2900,true,\r\n' +
        'org_2,"Say ""hi""",-500,false,"two\nlines"\r\n',
    );
  });

  it('neutralizes text a spreadsheet would run as a formula', () => {
    const csv = toCsv(['name'], [['=HYPERLINK("x")'], ['+1'], ['-2'], ['@SUM(A1)'], ['\tx']]);
    expect(csv.split('\r\n').slice(1, -1)).toEqual([
      `"'=HYPERLINK(""x"")"`,
      "'+1",
      "'-2",
      "'@SUM(A1)",
      "'\tx",
    ]);
  });
});
