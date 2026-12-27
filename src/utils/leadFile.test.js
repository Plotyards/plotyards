import test from 'node:test';
import assert from 'node:assert/strict';
import { utils, write } from '@e965/xlsx';
import { readLeadFile, parsePdfPage } from './leadFile.js';

for (const format of ['xlsx', 'xls', 'csv']) {
  test('read ' + format + ' with a title, reordered columns and repeated headers', async () => {
    const book = utils.book_new();
    const headers = ['S.No', 'Contact Number', 'Buyer Name', 'Email ID', 'Adset ID', 'Form ID'];
    utils.book_append_sheet(book, utils.aoa_to_sheet([
      ['Buyers'], headers, [1, 9876543210, 'Example Buyer', 'buyer@example.org', '111111111111111111', '222222222222222222'],
      headers, [2, '+91 98765 43210', 'Second']
    ]), 'Buyer list');
    const bytes = write(book, { type: 'array', bookType: format });
    const result = await readLeadFile(new File([bytes], 'buyers.' + format));
    assert.equal(result.length, 2);
    assert.equal(result[0].name, 'Example Buyer');
    assert.equal(result[0].phone, '9876543210');
    assert.equal(result[0].adsetId, '111111111111111111');
    assert.equal(result[1].phone, '+91 98765 43210');
  });
}

const part = (str, x, y) => ({ str, height: 14, transform: [1, 0, 0, 1, x, y] });
test('text PDF keeps wrapped fields on the correct row and ignores the footer', () => {
  const rows = parsePdfPage([
    part('S.No', 27, 518), part('Buyer Name', 67, 518), part('Contact', 202, 525), part('Number', 202, 511),
    part('Email ID', 290, 518), part('Adset ID', 520, 518), part('Form ID', 672, 518),
    part('1', 27, 492), part('Example', 67, 499), part('Buyer', 67, 485), part('+91987654', 202, 499),
    part('3210', 202, 485), part('buyer@', 290, 499), part('example.org', 290, 485), part('123456789012345678', 520, 492),
    part('2', 27, 460), part('Other', 67, 460), part('-', 202, 460), part('Page 1 of 2', 400, 12)
  ], 1);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].name, 'Example Buyer');
  assert.equal(rows[0].phone, '+919876543210');
  assert.equal(rows[0].email, 'buyer@example.org');
  assert.equal(rows[1].phone, '');
  assert.equal(rows[1].email, undefined);
});

test('reject unreadable and incorrectly labelled input', async () => {
  assert.throws(() => parsePdfPage([], 1), /text PDF/);
  await assert.rejects(readLeadFile(new File(['id,form\n1,2'], 'bad.csv')), /Buyer Name/);
});
