/**
 * Ajay Trader's – Google Sheet sync backend.
 * Paste this whole file into Extensions > Apps Script of your Google Sheet,
 * change SECRET_KEY, then Deploy > New deployment > Web app
 *   (Execute as: Me,  Who has access: Anyone).
 */
const SECRET_KEY = 'CHANGE-ME-to-a-long-random-word';

const ITEM_COLS = ['id','brand','cat','category','name','size','unit','mrp','rate','code','pack','updatedAt','deleted','ver'];
const EST_COLS  = ['id','no','kind','date','customer','phone','total','updatedAt','deleted','ver','json'];

function doGet() {
  return ContentService.createTextOutput('Ajay Trader\'s sync is running.');
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const req = JSON.parse(e.postData.contents);
    if (req.key !== SECRET_KEY) return out({ ok: false, error: 'Wrong secret key' });
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const items = sheet(ss, 'Items', ITEM_COLS);
    const ests  = sheet(ss, 'Estimates', EST_COLS);
    const sets  = sheet(ss, 'Settings', ['key','value']);
    const ver = Date.now();

    upsert(items, ITEM_COLS, req.items || [], ver, it => ({
      id: it.id, brand: it.brand, cat: it.cat, category: it.category, name: it.name, size: it.size,
      unit: it.unit, mrp: it.mrp, rate: it.rate == null ? '' : it.rate, code: it.code, pack: it.pack,
      updatedAt: it.updatedAt || 0, deleted: it.deleted ? 1 : 0
    }));
    upsert(ests, EST_COLS, req.estimates || [], ver, d => ({
      id: d.id, no: d.no, kind: d.kind, date: d.date, customer: (d.cust || {}).name || '', phone: (d.cust || {}).phone || '',
      total: d.total || 0, updatedAt: d.updatedAt || 0, deleted: d.deleted ? 1 : 0, json: JSON.stringify(d)
    }));

    // shared settings (shop details + trade discounts)
    let settings = null;
    const srow = readAll(sets, ['key','value']).find(r => r.key === 'shared');
    const stored = srow ? JSON.parse(srow.value) : null;
    if (req.settings && (!stored || (req.settings.updatedAt || 0) > (stored.updatedAt || 0))) {
      if (srow) sets.getRange(srow._row, 2).setValue(JSON.stringify(req.settings)); else sets.appendRow(['shared', JSON.stringify(req.settings)]);
      settings = req.settings;
    } else settings = stored;

    const since = +req.since || 0;
    const outItems = readAll(items, ITEM_COLS).filter(r => +r.ver > since).map(rowToItem);
    const outEsts  = readAll(ests, EST_COLS).filter(r => +r.ver > since).map(r => {
      const d = JSON.parse(r.json || '{}'); d.deleted = !!+r.deleted; d.updatedAt = +r.updatedAt; return d;
    });
    return out({ ok: true, ver: ver, items: outItems, estimates: outEsts, settings: settings });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  } finally { lock.releaseLock(); }
}

function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function sheet(ss, name, cols) {
  let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(cols); sh.setFrozenRows(1); sh.getRange(1,1,1,cols.length).setFontWeight('bold').setBackground('#0b0b0c').setFontColor('#d6a21e');
    if (name === 'Items') [5,6,10,11].forEach(c => sh.getRange(1,c,sh.getMaxRows(),1).setNumberFormat('@')); } // keep sizes like 3/4 as text, not dates
  return sh;
}

function readAll(sh, cols) {
  const n = sh.getLastRow(); if (n < 2) return [];
  const vals = sh.getRange(2, 1, n - 1, cols.length).getValues();
  return vals.map((v, i) => { const o = { _row: i + 2 }; cols.forEach((c, k) => o[c] = v[k]); return o; });
}

function upsert(sh, cols, list, ver, mapFn) {
  if (!list.length) return;
  const existing = readAll(sh, cols), idx = {};
  existing.forEach(r => idx[r.id] = r);
  const newRows = [];
  list.forEach(x => {
    const row = mapFn(x), cur = idx[row.id];
    if (cur && +cur.updatedAt > +row.updatedAt) return;        // sheet has newer data – keep it
    if (cur && +cur.updatedAt === +row.updatedAt && +row.updatedAt !== 0) return; // nothing changed
    row.ver = ver;
    const arr = cols.map(c => row[c] === undefined ? '' : row[c]);
    if (cur) sh.getRange(cur._row, 1, 1, cols.length).setValues([arr]); else newRows.push(arr);
  });
  if (newRows.length) sh.getRange(sh.getLastRow() + 1, 1, newRows.length, cols.length).setValues(newRows);
}

function rowToItem(r) {
  return { id: r.id, brand: r.brand, cat: r.cat, category: r.category, name: r.name, size: String(r.size), unit: r.unit,
    mrp: +r.mrp || 0, rate: r.rate === '' ? null : +r.rate, code: String(r.code), pack: String(r.pack),
    updatedAt: +r.updatedAt || 0, deleted: !!+r.deleted };
}
