const aliases = {
  serial: ['sno', 'srno', 'serialno', 'serialnumber', 'sr'],
  name: ['buyername', 'fullname', 'name', 'leadname', 'customername', 'clientname', 'contactname'],
  phone: ['contact', 'contactnumber', 'contactno', 'mobile', 'mobileno', 'mobilenumber', 'phone', 'phoneno', 'phonenumber', 'whatsapp', 'whatsappnumber'],
  email: ['email', 'emailid', 'emailaddress'],
  adsetId: ['adsetid'],
  formId: ['formid'],
  requirement: ['requirement', 'requirements', 'propertytype', 'interest'],
  message: ['message', 'notes', 'remarks', 'comment', 'comments']
};
const keyFor = label => {
  const key = String(label).toLowerCase().replace(/[^a-z0-9]/g, '');
  return Object.keys(aliases).find(field => aliases[field].includes(key));
};
const headersError = 'Use a table with Buyer Name and Contact Number columns. Email ID is optional.';
const cellText = value => String(value ?? '').trim().replace(/^[-–—]$/, '');

function parseSheet(table) {
  const start = table.findIndex(row => {
    const keys = row.map(keyFor);
    return keys.includes('name') && keys.includes('phone');
  });
  if (start < 0) throw new Error(headersError);
  const keys = table[start].map(keyFor);
  return table.slice(start + 1).flatMap((cells, i) => {
    const row = { line: 'Row ' + (start + i + 2) };
    keys.forEach((key, index) => {
      if (key && !row[key]) {
        const value = cellText(cells[index]);
        row[key] = key === 'phone' ? value.replace(/^'(?=\+)/, '') : value;
      }
    });
    if (keyFor(row.name) === 'name' && keyFor(row.phone) === 'phone') return [];
    return row.name || row.phone || row.email || row.serial ? [row] : [];
  });
}

// Use the serial number's baseline as the centre of each record. A wrapped
// phone, email or name may have text both above and below that baseline.
export function parsePdfPage(items, page) {
  const parts = items.filter(item => item.str?.trim()).map(item => ({
    text: item.str.trim().replace(/\0/g, ''), x: item.transform[4], y: item.transform[5],
    height: item.height || 10, width: item.width
  }));
  const name = parts.find(p => keyFor(p.text) === 'name');
  if (!name) throw new Error('Page ' + page + ' has no readable name column. Use a text PDF or Excel.');
  const headers = parts.filter(p => Math.abs(p.y - name.y) < name.height * 1.25);
  const columns = headers.map(p => ({ ...p, key: keyFor(p.text) }))
    .filter(p => p.key).sort((a, b) => a.x - b.x);
  if (!columns.some(col => col.key === 'phone')) throw new Error(headersError);
  const bottom = Math.min(...headers.map(p => p.y));
  const body = parts.filter(p => p.y < bottom - 2 && !/^page\s+\d+/i.test(p.text));
  const anchor = columns.find(c => c.key === 'serial') || columns.find(c => c.key === 'phone');
  const anchors = body.filter(p => Math.abs(p.x - anchor.x) < 4 &&
    (anchor.key === 'serial' ? /^\d+\.?$/.test(p.text) : /\d/.test(p.text)))
    .sort((a, b) => b.y - a.y);
  if (!anchors.length) throw new Error('No readable data rows on page ' + page + '. ' + headersError);
  const groups = anchors.map(() => ({}));
  for (const part of body) {
    const column = columns.findLast(col => part.x >= col.x - 3);
    if (!column || column.key === 'serial') continue;
    const index = anchors.findIndex((a, i) => !anchors[i + 1] || part.y > (a.y + anchors[i + 1].y) / 2);
    if (Math.abs(part.y - anchors[index].y) > part.height * 1.6) continue;
    (groups[index][column.key] ??= []).push(part);
  }
  return groups.map((group, i) => {
    const number = anchor.key === 'serial' ? anchors[i].text : i + 1;
    const row = { line: 'Page ' + page + ', row ' + number };
    for (const [key, values] of Object.entries(group)) {
      const compact = ['phone', 'email', 'adsetId', 'formId'].includes(key);
      values.sort((a, b) => Math.abs(b.y - a.y) < 2 ? a.x - b.x : b.y - a.y);
      row[key] = cellText(values.map((v, j) => {
        const prev = values[j - 1];
        const gap = prev && (Math.abs(prev.y - v.y) >= 2 || v.x - prev.x - prev.width > 1);
        return !compact && gap ? ' ' + v.text : v.text;
      }).join(''));
    }
    return row;
  });
}

export async function readLeadFile(file) {
  if (!file.size || file.size > 10 * 1024 * 1024) throw new Error('Choose a non-empty file up to 10 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  let rows = [];
  if (/\.pdf$/i.test(file.name)) {
    const { getDocumentProxy } = await import('unpdf');
    const pdf = await getDocumentProxy(bytes);
    try {
      if (pdf.numPages > 250) throw new Error('Split your PDF into files of up to 250 pages.');
      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n);
        const { items } = await page.getTextContent();
        rows.push(...parsePdfPage(items, n));
        page.cleanup();
      }
    } finally {
      await pdf.loadingTask.destroy();
    }
  } else if (/\.(xlsx?|csv)$/i.test(file.name)) {
    const { read, utils } = await import('@e965/xlsx');
    const book = read(bytes, { sheets: 0, raw: true, sheetRows: 5050, cellFormula: false });
    const sheet = book.Sheets[book.SheetNames[0]];
    if (!sheet?.['!ref']) throw new Error('The first worksheet is empty.');
    const range = utils.decode_range(sheet['!fullref'] || sheet['!ref']);
    if (range.e.r > 5048 || range.e.c > 255) throw new Error('Split the sheet into smaller tables of up to 5,000 leads and 256 columns.');
    rows = parseSheet(utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true }));
  } else {
    throw new Error('Choose an Excel, CSV or PDF file.');
  }
  if (!rows.length || rows.length > 5000) throw new Error('Choose a file containing 1 to 5,000 leads.');
  return rows;
}
