/* Ajay Trader's – price list, estimate & billing.  No build step, no dependencies. */
'use strict';

const LS = { items: 'at_items_v1', est: 'at_est_v1', set: 'at_set_v1', draft: 'at_draft_v1' };
const PAGE = 80;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const money = n => new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(+n || 0);
const r2 = n => Math.round((+n + Number.EPSILON) * 100) / 100;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const now = () => Date.now();
const jget = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const jset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('Storage full – export a backup'); } };

const CATVER = 2;
const DEFAULT_SET = {
  shopName: "Ajay Traders", shopAddr: 'Railway Station Road, Murud Tq, Dist:-Latur 413510', shopPhone: '', shopGstin: '27AYPPN1727J1ZZ', shopEmail: 'ajaynepte2@gmail.com', shopState: 'Maharashtra, Code : 27', billStart: 1018, shopQr: '',
  shopFooter: 'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.',
  disc: {}, // brand -> % off list
  syncUrl: '', syncKey: '', syncAuto: true, lastVer: 0, lastPush: 0, setUpdated: 0
};

const S = {
  items: [], est: [], set: { ...DEFAULT_SET }, tab: 'all', shown: PAGE, filtered: [],
  doc: null, syncing: false, syncTimer: null, taSel: 0, taList: []
};

/* ------------------------------------------------------------------ utils */
const norm = s => String(s || '').toLowerCase().replace(/[“”"″]/g, '').replace(/['’‘]/g, '').replace(/\s+/g, ' ').trim();
function indexItem(i) { i._s = norm([i.name, i.size, i.code, i.brand, i.category, i.unit].join(' ')); return i; }
function discFor(brand) { return +S.set.disc?.[brand] || 0; }
function sellPrice(i) { return i.rate != null && i.rate !== '' ? +i.rate : r2(+i.mrp * (1 - discFor(i.brand) / 100)); }
function hasPrice(i) { return +i.mrp > 0 || (i.rate != null && i.rate !== '' && +i.rate > 0); }
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 2600); }
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

function words(n) {
  n = Math.round(+n || 0); if (n === 0) return 'Zero';
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = x => x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? ' ' + a[x % 10] : '');
  const three = x => (x >= 100 ? a[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' : '') : '') + (x % 100 ? two(x % 100) : '');
  let out = '';
  const cr = Math.floor(n / 1e7); n %= 1e7; const lk = Math.floor(n / 1e5); n %= 1e5; const th = Math.floor(n / 1e3); n %= 1e3;
  if (cr) out += three(cr) + ' Crore '; if (lk) out += two(lk) + ' Lakh '; if (th) out += two(th) + ' Thousand '; if (n) out += three(n);
  return out.trim();
}

/* ------------------------------------------------------------------ load */
async function init() {
  S.set = { ...DEFAULT_SET, ...jget(LS.set, {}) };
  for (const k of ['shopAddr', 'shopGstin', 'shopEmail', 'shopState', 'shopFooter']) if (!S.set[k] || (k === 'shopFooter' && /^Thank you/.test(S.set[k]))) S.set[k] = DEFAULT_SET[k];
  if (S.set.shopName === "Ajay Trader's") S.set.shopName = 'Ajay Traders';
  if (!S.set.billStart) S.set.billStart = DEFAULT_SET.billStart;
  S.est = jget(LS.est, []);
  let items = jget(LS.items, null);
  if (items && S.set.catVer !== CATVER) {
    // new price list: drop the old built-in catalogue, keep items the user created themselves
    try {
      const seed = await (await fetch('catalog.json')).json();
      const keep = items.filter(i => /^u/.test(i.id));
      const gone = items.filter(i => !/^u/.test(i.id));
      const t = now();
      const tomb = S.set.lastVer ? gone.map(i => ({ id: i.id, brand: i.brand, cat: i.cat, category: i.category, name: i.name, size: i.size, unit: i.unit, mrp: 0, rate: null, code: '', pack: '', deleted: true, updatedAt: t })) : [];
      items = [...seed.map(i => ({ ...i, rate: i.rate ?? null, updatedAt: 0 })), ...keep, ...tomb];
      S.set.catVer = CATVER; saveSet(); jset(LS.items, items);
    } catch (e) { toast('Could not update catalogue'); }
  }
  if (!items) {
    try {
      const res = await fetch('catalog.json'); const seed = await res.json();
      items = seed.map(i => ({ ...i, rate: i.rate ?? null, updatedAt: 0 }));
      S.set.catVer = CATVER; saveSet();
    } catch (e) { items = []; toast('Could not load catalogue'); }
    jset(LS.items, items);
  }
  S.items = items.map(indexItem);
  buildFilters();
  bindUI();
  newDoc(true);
  render();
  renderHistory();
  updateSyncChip();
  if (S.set.syncUrl && S.set.syncAuto) scheduleSync(800);
  const qt = new URLSearchParams(location.search).get('tab'); if (['plumbing', 'electrical', 'estimate', 'all'].includes(qt)) setTab(qt);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
}

const saveItems = debounce(() => jset(LS.items, S.items.map(({ _s, ...r }) => r)), 350);
const saveEst = () => jset(LS.est, S.est);
const saveSet = () => jset(LS.set, S.set);
const saveDraft = debounce(() => jset(LS.draft, S.doc), 300);

/* ------------------------------------------------------------------ filters / catalogue */
function visibleItems() { return S.items.filter(i => !i.deleted); }
function buildFilters() {
  const live = visibleItems();
  const brands = [...new Set(live.map(i => i.brand))].sort();
  const bsel = $('#fBrand'), cur = bsel.value;
  bsel.innerHTML = '<option value="">All brands</option>' + brands.map(b => `<option>${esc(b)}</option>`).join('');
  bsel.value = brands.includes(cur) ? cur : '';
  $('#brandList').innerHTML = brands.map(b => `<option value="${esc(b)}">`).join('');
  buildCats();
}
function buildCats() {
  const live = visibleItems().filter(i => S.tab === 'all' || S.tab === 'estimate' || i.cat === S.tab).filter(i => !$('#fBrand').value || i.brand === $('#fBrand').value);
  const cats = [...new Set(live.map(i => i.category))].sort();
  const csel = $('#fCat'), cur = csel.value;
  csel.innerHTML = '<option value="">All categories</option>' + cats.map(c => `<option>${esc(c)}</option>`).join('');
  csel.value = cats.includes(cur) ? cur : '';
  $('#catList').innerHTML = [...new Set(visibleItems().map(i => i.category))].sort().map(c => `<option value="${esc(c)}">`).join('');
}

function applyFilter() {
  const toks = norm($('#q').value).split(' ').filter(Boolean);
  const brand = $('#fBrand').value, cat = $('#fCat').value, only = $('#onlyEdited').checked;
  let r = S.items.filter(i => !i.deleted && (S.tab === 'all' || i.cat === S.tab) && (!brand || i.brand === brand) && (!cat || i.category === cat) && (!only || i.updatedAt > 0) && toks.every(t => i._s.includes(t)));
  const sort = $('#fSort').value;
  if (sort === 'name') r.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name, undefined, { numeric: true }) || (+a.mrp - +b.mrp));
  if (sort === 'plow') r.sort((a, b) => sellPrice(a) - sellPrice(b));
  if (sort === 'phigh') r.sort((a, b) => sellPrice(b) - sellPrice(a));
  if (sort === 'recent') r.sort((a, b) => b.updatedAt - a.updatedAt);
  S.filtered = r;
}

function rowHTML(i) {
  const sp = sellPrice(i), custom = i.rate != null && i.rate !== '';
  const listCell = +i.mrp > 0 ? `₹ ${money(i.mrp)}` : hasPrice(i) ? '<span class="price na">—</span>' : '<span class="price na">on request</span>';
  const mine = hasPrice(i) ? `₹ ${money(sp)}<small>${custom ? 'my rate' : (discFor(i.brand) ? '−' + discFor(i.brand) + '% off list' : 'list')}</small>` : '<span class="price na">set rate</span>';
  return `<div class="lrow" data-id="${i.id}">
    <div class="c-name"><div class="iname">${esc(i.name)}</div>
      <div class="isub"><span class="tag ${i.cat === 'plumbing' ? 'p' : 'e'}">${i.cat === 'plumbing' ? 'Plumbing' : 'Electrical'}</span>${i.updatedAt > 0 ? '<span class="tag ed">edited</span>' : ''}${esc(i.brand)} · ${esc(i.category)}${i.code ? ' · #' + esc(i.code) : ''}</div></div>
    <div class="c-size size">${esc(i.size) || '—'}</div>
    <div class="c-unit">${esc(i.unit || 'pc')}</div>
    <div class="c-list r price">${listCell}</div>
    <div class="c-mine r price mine">${mine}</div>
    <div class="c-act racts"><button class="add" data-act="add" title="Add to estimate">＋ Add</button><button data-act="edit" title="Edit item / rate">✎</button><button data-act="del" title="Delete item">🗑</button></div>
  </div>`;
}

function render() {
  applyFilter();
  const list = $('#list'), f = S.filtered, show = f.slice(0, S.shown);
  const head = `<div class="lhead"><div>Material</div><div>Size</div><div>Unit</div><div class="r">List ₹</div><div class="r">My rate ₹</div><div class="r">Actions</div></div>`;
  list.innerHTML = f.length ? head + show.map(rowHTML).join('') : '<div class="empty">No items match. Try fewer words, or press <b>+ Add item</b>.</div>';
  $('#count').textContent = `${f.length.toLocaleString('en-IN')} item${f.length === 1 ? '' : 's'}`;
  $('#moreBtn').hidden = f.length <= S.shown;
  $('#moreBtn').textContent = `Show more (${Math.min(PAGE, f.length - S.shown)} of ${f.length - S.shown} remaining)`;
  updateFab();
}

/* ------------------------------------------------------------------ item add/edit/delete */
let editing = null;
function openItem(id) {
  const dlg = $('#itemDlg'), f = $('#itemForm');
  editing = id ? S.items.find(i => i.id === id) : null;
  $('#itemTitle').textContent = editing ? 'Edit item / rate' : 'Add new item';
  $('#itemDelete').hidden = !editing;
  const d = editing || { cat: S.tab === 'electrical' ? 'electrical' : 'plumbing', brand: '', category: '', name: '', size: '', unit: 'pc', mrp: '', rate: '', code: '', pack: '' };
  for (const k of ['name', 'cat', 'brand', 'category', 'size', 'unit', 'mrp', 'rate', 'code', 'pack']) f.elements[k].value = d[k] ?? '';
  const upd = () => { const m = +f.elements.mrp.value || 0, b = f.elements.brand.value; $('#rateHint').textContent = m ? `Auto rate if left blank: ₹ ${money(r2(m * (1 - discFor(b) / 100)))}  (list ₹ ${money(m)} − ${discFor(b)}% trade discount)` : ''; };
  f.oninput = upd; upd();
  dlgOpen(dlg);
}
$('#itemForm').addEventListener('submit', e => {
  const f = e.target, v = k => f.elements[k].value.trim();
  const data = { name: v('name'), cat: v('cat'), brand: v('brand'), category: v('category'), size: v('size'), unit: v('unit') || 'pc', mrp: +v('mrp') || 0, rate: v('rate') === '' ? null : +v('rate'), code: v('code'), pack: v('pack'), updatedAt: now() };
  if (editing) Object.assign(editing, data);
  else S.items.unshift({ id: uid('u'), ...data });
  indexItem(editing || S.items[0]);
  saveItems(); buildFilters(); render(); scheduleSync(); toast(editing ? 'Item updated' : 'Item added');
});
$('#itemDelete').onclick = () => {
  if (!editing) return;
  if (!confirm(`Delete "${editing.name}" ${editing.size || ''}?\nIt will disappear from all synced devices.`)) return;
  editing.deleted = true; editing.updatedAt = now(); saveItems(); $('#itemDlg').close(); buildFilters(); render(); scheduleSync(); toast('Item deleted');
};
function quickDelete(id) {
  const i = S.items.find(x => x.id === id); if (!i) return;
  if (!confirm(`Delete "${i.name}" ${i.size || ''}?`)) return;
  i.deleted = true; i.updatedAt = now(); saveItems(); buildFilters(); render(); scheduleSync(); toast('Item deleted');
}

$('#bulkBtn').onclick = () => {
  applyFilter();
  $('#bulkInfo').textContent = `This will change prices of the ${S.filtered.length.toLocaleString('en-IN')} items currently shown (use search / brand / category to narrow them first).`;
  dlgOpen($('#bulkDlg'));
};
$('#bulkForm').addEventListener('submit', e => {
  const f = e.target, pct = +f.elements.pct.value, what = f.elements.what.value; if (!pct) return;
  const k = 1 + pct / 100, t = now();
  if (!confirm(`Change ${S.filtered.length} items by ${pct > 0 ? '+' : ''}${pct}% ?`)) return;
  S.filtered.forEach(i => {
    if (what !== 'rate') i.mrp = r2(i.mrp * k);
    if ((what === 'rate' || what === 'both') && i.rate != null) i.rate = r2(i.rate * k);
    i.updatedAt = t;
  });
  saveItems(); render(); scheduleSync(); toast('Prices updated');
});

/* ------------------------------------------------------------------ estimate document */
function blankDoc(kind = 'estimate') {
  return { id: uid('d'), kind, no: nextNo(kind), date: new Date().toISOString().slice(0, 10), cust: { name: '', phone: '', addr: '', gstin: '', state: '' }, lines: [], discType: 'pct', discVal: 0, gst: 0, notes: '', paid: 0, updatedAt: 0, saved: false };
}
function fyOf(date) {
  const dt = date ? new Date(date) : new Date(), y = dt.getFullYear(), m = dt.getMonth();
  const s = m >= 3 ? y : y - 1; return String(s).slice(2) + '/' + String(s + 1).slice(2);
}
function nextNo(kind, date) {
  if (kind === 'bill') {
    const pre = 'AT-' + fyOf(date) + '-';
    const max = S.est.filter(d => d.kind === 'bill' && String(d.no).startsWith(pre)).reduce((m, d) => Math.max(m, parseInt(String(d.no).slice(pre.length), 10) || 0), 0);
    return pre + Math.max(max + 1, +S.set.billStart || 1);
  }
  const max = S.est.filter(d => d.kind === kind).reduce((m, d) => Math.max(m, parseInt(String(d.no).replace(/\D/g, ''), 10) || 0), 0);
  return 'EST-' + String(max + 1).padStart(4, '0');
}
function newDoc(boot) {
  const d = boot ? jget(LS.draft, null) : null;
  S.doc = d && d.lines ? d : blankDoc();
  loadDocToForm();
}
function loadDocToForm() {
  const d = S.doc;
  document.body.classList.toggle('is-bill', d.kind === 'bill');
  $$('#kindSeg button').forEach(b => b.classList.toggle('on', b.dataset.kind === d.kind));
  $('#docNo').textContent = d.no; $('#docDate').value = d.date;
  $('#cName').value = d.cust.name; $('#cPhone').value = d.cust.phone; $('#cAddr').value = d.cust.addr; $('#cGstin').value = d.cust.gstin; $('#cState').value = d.cust.state || '';
  $('#discType').value = d.discType; $('#discVal').value = d.discVal; $('#gstSel').value = String(d.gst); $('#eNotes').value = d.notes; $('#paid').value = d.paid;
  $('#toBill').hidden = d.kind === 'bill';
  renderLines();
}
function calc(d) {
  const sub = r2(d.lines.reduce((s, l) => s + (+l.qty || 0) * (+l.rate || 0), 0));
  const disc = r2(d.discType === 'pct' ? sub * (+d.discVal || 0) / 100 : Math.min(+d.discVal || 0, sub));
  const taxable = r2(sub - disc), gst = r2(taxable * (+d.gst || 0) / 100);
  const raw = r2(taxable + gst), grand = Math.round(raw), round = r2(grand - raw);
  return { sub, disc, taxable, gst, round, grand, bal: r2(grand - (+d.paid || 0)) };
}
function renderLines() {
  const d = S.doc, tb = $('#lines tbody');
  tb.innerHTML = d.lines.map((l, n) => `<tr data-n="${n}">
    <td>${n + 1}</td>
    <td class="nm"><input data-f="name" value="${esc(l.name)}"></td>
    <td class="sz"><input data-f="size" value="${esc(l.size)}"></td>
    <td class="h"><input data-f="hsn" value="${esc(l.hsn || '')}"></td>
    <td class="q num"><input data-f="qty" type="number" min="0" step="any" value="${l.qty}"></td>
    <td class="u"><input data-f="unit" value="${esc(l.unit)}"></td>
    <td class="r num"><input data-f="rate" type="number" min="0" step="any" value="${l.rate}"></td>
    <td class="amt" data-amt>${money((+l.qty || 0) * (+l.rate || 0))}</td>
    <td><button class="x" data-del title="Remove">✕</button></td></tr>`).join('');
  $('#emptyLines').hidden = d.lines.length > 0;
  $('#lines').hidden = d.lines.length === 0;
  totals();
}
function totals() {
  const d = S.doc, c = calc(d);
  $('#tSub').textContent = money(c.sub); $('#tDisc').textContent = '− ' + money(c.disc); $('#tGst').textContent = money(c.gst);
  $('#tRound').textContent = (c.round >= 0 ? '+ ' : '− ') + money(Math.abs(c.round)); $('#tGrand').textContent = '₹ ' + money(c.grand);
  $('#tWords').textContent = c.grand ? 'Rupees ' + words(c.grand) + ' Only' : '';
  $('#tBal').textContent = 'Balance ₹ ' + money(c.bal);
  $('#estBadge').textContent = d.lines.length; updateFab(); saveDraft();
}
function readForm() {
  const d = S.doc;
  d.date = $('#docDate').value; d.cust = { name: $('#cName').value.trim(), phone: $('#cPhone').value.trim(), addr: $('#cAddr').value.trim(), gstin: $('#cGstin').value.trim(), state: $('#cState').value.trim() };
  d.discType = $('#discType').value; d.discVal = +$('#discVal').value || 0; d.gst = +$('#gstSel').value || 0; d.notes = $('#eNotes').value; d.paid = +$('#paid').value || 0;
}
function addToDoc(item, qty = 1) {
  const sp = sellPrice(item);
  const ex = S.doc.lines.find(l => l.itemId === item.id && +l.rate === sp);
  if (ex) ex.qty = (+ex.qty || 0) + qty;
  else {
    let hsn = item.hsn || '';
    if (!hsn) for (const d of S.est) { const m = d.lines.find(l => l.itemId === item.id && l.hsn); if (m) { hsn = m.hsn; break; } }
    S.doc.lines.push({ itemId: item.id, name: item.name, size: item.size, unit: item.unit || 'pc', hsn, qty, rate: sp });
  }
  renderLines(); toast(`Added: ${item.name} ${item.size || ''}`);
}
function updateFab() {
  const n = S.doc?.lines.length || 0;
  $('#fab').hidden = !(n && S.tab !== 'estimate');
  $('#fabCount').textContent = n; $('#fabTotal').textContent = '₹' + money(calc(S.doc).grand);
}
function saveDoc(silent) {
  readForm(); const d = S.doc;
  if (!d.lines.length) { toast('Add at least one material'); return false; }
  d.updatedAt = now(); d.saved = true; d.total = calc(d).grand;
  const k = S.est.findIndex(x => x.id === d.id);
  const copy = JSON.parse(JSON.stringify(d));
  if (k >= 0) S.est[k] = copy; else S.est.unshift(copy);
  saveEst(); renderHistory(); scheduleSync(); if (!silent) toast(`${d.no} saved`);
  return true;
}
function renderHistory() {
  const q = norm($('#hSearch').value), f = $('#hFilter').value;
  const rows = S.est.filter(d => !d.deleted && (f === 'all' || d.kind === f) && (!q || norm(d.no + ' ' + d.cust.name + ' ' + d.cust.phone).includes(q))).sort((a, b) => b.updatedAt - a.updatedAt);
  $('#history').innerHTML = rows.length ? rows.map(d => `<div class="hrow ${S.doc && d.id === S.doc.id ? 'cur' : ''}" data-id="${d.id}">
    <div class="t"><span>${esc(d.cust.name || 'Walk-in')}</span><span>₹ ${money(d.total ?? calc(d).grand)}</span></div>
    <div class="s"><span>${esc(d.no)} · ${esc(d.date)}</span><span class="k ${d.kind}">${d.kind === 'bill' ? 'BILL' : 'ESTIMATE'}</span></div>
    <div class="s"><span>${d.lines.length} item${d.lines.length === 1 ? '' : 's'}</span><a href="#" data-delhist="${d.id}" style="color:#b3261e">delete</a></div></div>`).join('') : '<div class="empty">Nothing saved yet.</div>';
}
function setKind(kind) {
  readForm(); const d = S.doc; if (d.kind === kind) return;
  if (kind === 'bill') { d.estNo = d.no; d.kind = 'bill'; d.no = nextNo('bill', d.date); }
  else { d.kind = 'estimate'; d.no = d.estNo || nextNo('estimate'); delete d.estNo; }
  loadDocToForm();
}

/* typeahead */
function taSearch() {
  const toks = norm($('#eq').value).split(' ').filter(Boolean), box = $('#eqResults');
  if (!toks.length) { box.hidden = true; return; }
  S.taList = S.items.filter(i => !i.deleted && toks.every(t => i._s.includes(t))).slice(0, 40); S.taSel = 0;
  box.innerHTML = S.taList.length ? S.taList.map((i, n) => `<div class="ta-row ${n === 0 ? 'sel' : ''}" data-n="${n}"><div class="l"><b>${esc(i.name)} ${esc(i.size)}</b><span>${esc(i.brand)} · ${esc(i.category)}${i.code ? ' · #' + esc(i.code) : ''}</span></div><div class="r">${hasPrice(i) ? '₹ ' + money(sellPrice(i)) : 'set rate'}</div></div>`).join('') : '<div class="empty">No match</div>';
  box.hidden = false;
}

/* ------------------------------------------------------------------ print / share */
function printDoc() {
  readForm(); const d = S.doc; if (!d.lines.length) return toast('Add at least one material');
  const c = calc(d), s = S.set, bill = d.kind === 'bill';
  const unit = u => (!u || /^pc$|^pcs$/i.test(u)) ? 'Nos' : u;
  const inter = d.cust.state && s.shopState && norm(d.cust.state) !== norm(s.shopState);
  const half = r2(c.gst / 2), gr = d.gst / (inter ? 1 : 2);
  const qtyTot = d.lines.reduce((t, l) => t + (+l.qty || 0), 0);
  const dt = new Date(d.date), mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dated = `${dt.getDate()}-${mon[dt.getMonth()]}-${String(dt.getFullYear()).slice(2)}`;
  const cells = ['Delivery Note', 'Mode/Terms of Payment', 'Reference No. & Date.', 'Other References', "Buyer's Order No.", 'Dated', 'Dispatch Doc No.', 'Delivery Note Date', 'Dispatched through', 'Destination'];
  const rows = d.lines.map((l, n) => {
    const r = +l.rate || 0, inc = r2(r * (1 + (+d.gst || 0) / 100));
    return `<tr><td class="n">${n + 1}</td><td class="d">${esc(l.name)}${l.size ? ' ' + esc(l.size) : ''}</td><td>${esc(l.hsn || '')}</td><td class="q">${+l.qty} ${esc(unit(l.unit))}</td><td class="n">${d.gst ? money(inc) : ''}</td><td class="n">${money(r)}</td><td>${esc(unit(l.unit))}</td><td class="a">${money(r * l.qty)}</td></tr>`;
  }).join('');
  const sumRow = (label, pct, val) => `<tr><td></td><td class="tl">${label}</td><td></td><td></td><td></td><td></td><td class="n">${pct}</td><td class="a">${val}</td></tr>`;
  $('#printArea').innerHTML = `<div class="pr">
    <h1>${bill ? 'Tax Invoice' : 'Estimate / Quotation'}</h1>
    <div class="box top"><div class="l">
      <b style="font-size:13px">${esc(s.shopName)}</b><div class="sm">${esc(s.shopAddr)}</div>
      ${s.shopGstin ? `<div>GSTIN/UIN: ${esc(s.shopGstin)}</div>` : ''}${s.shopState ? `<div>State Name : ${esc(s.shopState)}</div>` : ''}${s.shopEmail ? `<div>E-Mail : ${esc(s.shopEmail)}</div>` : ''}${s.shopPhone ? `<div>Ph : ${esc(s.shopPhone)}</div>` : ''}
      <div style="border-top:1px solid #000;margin:3px -5px 0;padding:2px 5px 0">Buyer (Bill to)<br><b style="font-size:13px">${esc(d.cust.name || 'Cash Customer')}</b>
      ${d.cust.addr ? `<div>${esc(d.cust.addr)}</div>` : ''}${d.cust.phone ? `<div>Ph: ${esc(d.cust.phone)}</div>` : ''}${d.cust.gstin ? `<div>GSTIN/UIN: ${esc(d.cust.gstin)}</div>` : ''}${d.cust.state ? `<div class="sm">State Name : ${esc(d.cust.state)}</div>` : ''}</div>
    </div><div class="r">
      <div>${bill ? 'Invoice No.' : 'Estimate No.'}<b>${esc(d.no)}</b></div><div>Dated<b>${dated}</b></div>
      ${cells.map(t => `<div>${t}</div>`).join('')}
      <div class="full">Terms of Delivery${d.notes ? `<br>${esc(d.notes).replace(/\n/g, '<br>')}` : ''}</div>
    </div></div>
    <table class="it"><thead><tr><th style="width:6mm">Sl<br>No.</th><th>Description of Goods</th><th style="width:21mm">HSN/SAC</th><th style="width:19mm">Quantity</th><th style="width:19mm">Rate<br><small>(Incl. of Tax)</small></th><th style="width:19mm">Rate</th><th style="width:10mm">per</th><th style="width:24mm">Amount</th></tr></thead><tbody>
    ${rows}
    <tr class="sp"><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td class="n" style="border-top:1px solid #000;font-size:13px">${money(c.sub)}</td></tr>
    ${c.disc ? sumRow('Less: Discount', '', '− ' + money(c.disc)) : ''}
    ${d.gst ? (inter ? sumRow('IGST', gr + ' %', money(c.gst)) : sumRow('CGST', gr + ' %', money(half)) + sumRow('SGST', gr + ' %', money(r2(c.gst - half)))) : ''}
    ${c.round ? sumRow('R/O', '', (c.round < 0 ? '-' : '') + money(Math.abs(c.round))) : ''}
    <tr class="fill"><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr class="tot"><td></td><td style="text-align:right;font-weight:400;font-size:12px">Total</td><td></td><td class="q">${qtyTot} ${d.lines.length && new Set(d.lines.map(l => unit(l.unit))).size === 1 ? esc(unit(d.lines[0].unit)) : ''}</td><td></td><td></td><td></td><td class="a">₹ ${money(c.grand)}</td></tr>
    </tbody></table>
    <div class="inw"><div><small>Amount Chargeable (in words)</small><br><b style="font-size:13px">INR ${words(c.grand)} Only</b>${bill && d.paid ? `<br><small>Received: ₹ ${money(d.paid)} &nbsp; Balance due: <b>₹ ${money(c.bal)}</b></small>` : ''}</div><i>E. &amp; O.E</i></div>
    <div class="bot"><div class="l">${s.shopQr ? `<img class="qr" src="${s.shopQr}" alt=""><div class="sm" style="margin-left:2px">Scan to pay</div>` : ''}<div class="sm" style="margin-top:6px"><u>Declaration</u><br>${esc(s.shopFooter)}</div></div>
      <div class="r"><b>for ${esc(s.shopName)}</b><span class="sm">Authorised Signatory</span></div></div>
    <div class="cg">${bill ? 'This is a Computer Generated Invoice' : 'This is an estimate, not a tax invoice'}</div></div>`;
  const t = document.title; document.title = `${d.no} ${d.cust.name || ''}`.trim();
  setTimeout(() => { window.print(); document.title = t; }, 60);
}
function shareWA() {
  readForm(); const d = S.doc; if (!d.lines.length) return toast('Add at least one material');
  const c = calc(d);
  let t = `*${S.set.shopName}*\n${d.kind === 'bill' ? 'Bill' : 'Estimate'} ${d.no}  (${d.date.split('-').reverse().join('/')})\n${d.cust.name ? 'Customer: ' + d.cust.name + '\n' : ''}\n`;
  d.lines.forEach((l, n) => t += `${n + 1}. ${l.name}${l.size ? ' ' + l.size : ''} – ${+l.qty} ${l.unit} × ${money(l.rate)} = ${money(l.qty * l.rate)}\n`);
  t += `\nSubtotal: ${money(c.sub)}\n${c.disc ? 'Discount: -' + money(c.disc) + '\n' : ''}${d.gst ? 'GST ' + d.gst + '%: ' + money(c.gst) + '\n' : ''}*Total: ₹ ${money(c.grand)}*`;
  if (S.set.shopPhone) t += `\n\n${S.set.shopName} · ${S.set.shopPhone}`;
  const ph = d.cust.phone.replace(/\D/g, '');
  window.open(`https://wa.me/${ph.length === 10 ? '91' + ph : ph}?text=${encodeURIComponent(t)}`, '_blank');
}

/* ------------------------------------------------------------------ settings / backup */
function openSettings() {
  const f = $('#setForm').elements, s = S.set;
  for (const k of ['shopName', 'shopAddr', 'shopPhone', 'shopGstin', 'shopEmail', 'shopState', 'billStart', 'shopFooter', 'syncUrl', 'syncKey']) f[k].value = s[k] || '';
  $('#qrState').textContent = s.shopQr ? '✓ saved' : 'none';
  f.syncAuto.checked = !!s.syncAuto;
  const brands = [...new Set(S.items.filter(i => !i.deleted).map(i => i.brand))].sort();
  $('#discGrid').innerHTML = brands.map(b => `<label>${esc(b)} – discount % <input type="number" step="any" min="0" max="90" data-brand="${esc(b)}" value="${s.disc?.[b] || 0}"></label>`).join('');
  dlgOpen($('#settingsDlg'));
}
$('#setForm').addEventListener('submit', () => {
  const f = $('#setForm').elements, s = S.set;
  for (const k of ['shopName', 'shopAddr', 'shopPhone', 'shopGstin', 'shopEmail', 'shopState', 'billStart', 'shopFooter', 'syncUrl', 'syncKey']) s[k] = f[k].value.trim();
  s.billStart = +s.billStart || DEFAULT_SET.billStart;
  s.syncAuto = f.syncAuto.checked; s.disc = {};
  $$('#discGrid input').forEach(i => { if (+i.value) s.disc[i.dataset.brand] = +i.value; });
  s.setUpdated = now(); saveSet(); render(); updateSyncChip(); scheduleSync(); toast('Settings saved');
});
$('#exportBtn').onclick = () => {
  const blob = new Blob([JSON.stringify({ v: 1, at: new Date().toISOString(), items: S.items.filter(i => i.updatedAt > 0).map(({ _s, ...r }) => r), estimates: S.est, settings: S.set }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `ajay-traders-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
};
$('#importBtn').onclick = () => $('#importFile').click();
$('#importFile').onchange = async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const b = JSON.parse(await file.text()); let n = 0;
    (b.items || []).forEach(i => { mergeItem(i); n++; });
    (b.estimates || []).forEach(d => mergeEst(d));
    if (b.settings) { S.set = { ...S.set, ...b.settings }; saveSet(); }
    saveItems(); saveEst(); buildFilters(); render(); renderHistory(); toast(`Imported ${n} item edits`);
  } catch { toast('Not a valid backup file'); }
  e.target.value = '';
};
$('#resetBtn').onclick = () => {
  if (!confirm('Remove ALL your price edits, added items and deletions on THIS device and restore the original price lists?\n(Saved estimates/bills are kept.)')) return;
  localStorage.removeItem(LS.items); location.reload();
};

/* ------------------------------------------------------------------ Google Sheet sync */
function mergeItem(r) {
  const k = S.items.findIndex(i => i.id === r.id);
  if (k < 0) { S.items.push(indexItem({ ...r })); return true; }
  if ((r.updatedAt || 0) > (S.items[k].updatedAt || 0)) { S.items[k] = indexItem({ ...r }); return true; }
  return false;
}
function mergeEst(r) {
  const k = S.est.findIndex(d => d.id === r.id);
  if (k < 0) { S.est.push(r); return true; }
  if ((r.updatedAt || 0) > (S.est[k].updatedAt || 0)) { S.est[k] = r; return true; }
  return false;
}
function updateSyncChip(state, msg) {
  const c = $('#syncBtn'), l = $('#syncLabel');
  c.className = 'chip ' + (state || (S.set.syncUrl ? (S.set.lastVer ? 'ok' : 'off') : 'off'));
  l.textContent = msg || (S.set.syncUrl ? (S.set.lastVer ? 'Synced' : 'Tap to sync') : 'Not synced');
}
function scheduleSync(ms = 4000) {
  if (!S.set.syncUrl || !S.set.syncAuto) return;
  clearTimeout(S.syncTimer); S.syncTimer = setTimeout(() => sync(), ms);
}
async function sync(opts = {}) {
  const s = S.set;
  if (!s.syncUrl) { toast('Add the Google Sheet web-app URL in Settings first'); openSettings(); return; }
  if (S.syncing) return; S.syncing = true; updateSyncChip('busy', 'Syncing…');
  const t0 = now();
  const items = (opts.all ? S.items : S.items.filter(i => i.updatedAt > s.lastPush)).map(({ _s, ...r }) => r);
  const estimates = opts.all ? S.est : S.est.filter(d => d.updatedAt > s.lastPush);
  const body = { key: s.syncKey, action: 'sync', since: s.lastVer || 0, items, estimates, settings: { disc: s.disc, shopName: s.shopName, shopAddr: s.shopAddr, shopPhone: s.shopPhone, shopGstin: s.shopGstin, shopEmail: s.shopEmail, shopState: s.shopState, billStart: s.billStart, shopFooter: s.shopFooter, updatedAt: s.setUpdated || 0 } };
  try {
    const res = await fetch(s.syncUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow' });
    const j = await res.json();
    if (!j.ok) throw new Error(j.error || 'Sync failed');
    let changed = 0;
    (j.items || []).forEach(r => { if (mergeItem(r)) changed++; });
    (j.estimates || []).forEach(r => { if (mergeEst(r)) changed++; });
    if (j.settings && (j.settings.updatedAt || 0) > (s.setUpdated || 0)) { const { updatedAt, ...rest } = j.settings; Object.assign(s, rest, { setUpdated: updatedAt }); changed++; }
    s.lastVer = j.ver || s.lastVer; s.lastPush = t0;
    saveSet(); saveItems(); saveEst();
    if (changed) { buildFilters(); render(); renderHistory(); }
    updateSyncChip('ok', 'Synced ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    if (opts.manual) toast(`Sync done – sent ${items.length + estimates.length}, received ${changed}`);
  } catch (e) {
    updateSyncChip('err', 'Sync error'); if (opts.manual || !navigator.onLine === false) console.warn(e);
    if (opts.manual) toast('Sync failed: ' + e.message);
  } finally { S.syncing = false; }
}

/* ------------------------------------------------------------------ dialogs helper */
function dlgOpen(d) { if (!d.open) d.showModal(); }
$$('dialog [data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
$$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));

/* ------------------------------------------------------------------ UI wiring */
function setTab(t) {
  S.tab = t; S.shown = PAGE;
  $$('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
  $('#view-catalog').hidden = t === 'estimate'; $('#view-estimate').hidden = t !== 'estimate';
  if (t !== 'estimate') { buildCats(); render(); } else { updateFab(); renderHistory(); }
  window.scrollTo({ top: 0 });
}
function bindUI() {
  $$('.tab').forEach(b => b.onclick = () => setTab(b.dataset.tab));
  const rr = debounce(() => { S.shown = PAGE; render(); }, 120);
  $('#q').oninput = rr; $('#fSort').onchange = rr; $('#onlyEdited').onchange = rr;
  $('#fBrand').onchange = () => { buildCats(); S.shown = PAGE; render(); };
  $('#fCat').onchange = () => { S.shown = PAGE; render(); };
  $('#moreBtn').onclick = () => { S.shown += PAGE; render(); };
  $('#addItemBtn').onclick = () => openItem(null);
  $('#settingsBtn').onclick = openSettings;
  $('#syncBtn').onclick = () => sync({ manual: true });
  $('#testSync').onclick = () => { $('#setForm').requestSubmit(); sync({ manual: true }); };
  $('#pushAll').onclick = () => { if (!S.set.syncUrl) return toast('Enter the web app URL first'); if (confirm('Upload the whole catalogue (about 3,200 items) to your Google Sheet? Do this once, from one device.')) { S.set.lastVer = 0; sync({ all: true, manual: true }); } };
  $('#fab').onclick = () => setTab('estimate');
  $('#list').onclick = e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const id = b.closest('.lrow').dataset.id, it = S.items.find(i => i.id === id);
    if (b.dataset.act === 'add') { if (!hasPrice(it)) toast('No price in list – set a rate first (✎)'); addToDoc(it); }
    if (b.dataset.act === 'edit') openItem(id);
    if (b.dataset.act === 'del') quickDelete(id);
  };
  $('#list').ondblclick = e => { const r = e.target.closest('.lrow'); if (r) openItem(r.dataset.id); };

  // estimate
  $('#qrFile').onchange = e => {
    const fl = e.target.files[0]; if (!fl) return; const im = new Image();
    im.onload = () => { const k = Math.min(1, 400 / Math.max(im.width, im.height)), cv = document.createElement('canvas'); cv.width = im.width * k; cv.height = im.height * k; cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); S.set.shopQr = cv.toDataURL('image/png'); saveSet(); $('#qrState').textContent = '✓ saved'; };
    im.src = URL.createObjectURL(fl);
  };
  $$('#kindSeg button').forEach(b => b.onclick = () => setKind(b.dataset.kind));
  ['#docDate', '#cName', '#cPhone', '#cAddr', '#cGstin', '#cState', '#discType', '#discVal', '#gstSel', '#eNotes', '#paid'].forEach(s => $(s).addEventListener('input', () => { readForm(); totals(); }));
  $('#lines tbody').addEventListener('input', e => {
    const tr = e.target.closest('tr'), n = +tr.dataset.n, f = e.target.dataset.f, l = S.doc.lines[n];
    l[f] = (f === 'qty' || f === 'rate') ? e.target.value : e.target.value;
    tr.querySelector('[data-amt]').textContent = money((+l.qty || 0) * (+l.rate || 0)); totals();
  });
  $('#lines tbody').addEventListener('click', e => { if (e.target.closest('[data-del]')) { S.doc.lines.splice(+e.target.closest('tr').dataset.n, 1); renderLines(); } });
  $('#eq').oninput = debounce(taSearch, 100);
  $('#eq').onkeydown = e => {
    const rows = $$('#eqResults .ta-row'); if (!rows.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); S.taSel = (S.taSel + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length; rows.forEach((r, n) => r.classList.toggle('sel', n === S.taSel)); rows[S.taSel].scrollIntoView({ block: 'nearest' }); }
    if (e.key === 'Enter') { e.preventDefault(); pickTA(S.taSel); }
    if (e.key === 'Escape') $('#eqResults').hidden = true;
  };
  $('#eqResults').onclick = e => { const r = e.target.closest('.ta-row'); if (r) pickTA(+r.dataset.n); };
  document.addEventListener('click', e => { if (!e.target.closest('.adder')) $('#eqResults').hidden = true; });
  $('#addCustom').onclick = () => { S.doc.lines.push({ itemId: null, name: '', size: '', unit: 'pc', qty: 1, rate: 0 }); renderLines(); $('#lines tbody tr:last-child input').focus(); };
  $('#saveDoc').onclick = () => { if (saveDoc()) loadDocToForm(); };
  $('#toBill').onclick = () => { setKind('bill'); if (saveDoc(true)) toast(`Converted to ${S.doc.no}`); loadDocToForm(); };
  $('#printDoc').onclick = () => { if (S.doc.lines.length) saveDoc(true); printDoc(); };
  $('#waDoc').onclick = shareWA;
  $('#newDoc').onclick = () => { if (S.doc.lines.length && !S.est.find(d => d.id === S.doc.id) && !confirm('Discard the current unsaved document?')) return; S.doc = blankDoc(); loadDocToForm(); renderHistory(); };
  $('#hSearch').oninput = debounce(renderHistory, 120); $('#hFilter').onchange = renderHistory;
  $('#history').onclick = e => {
    const del = e.target.closest('[data-delhist]');
    if (del) { e.preventDefault(); e.stopPropagation(); if (!confirm('Delete this saved document?')) return; const d = S.est.find(x => x.id === del.dataset.delhist); d.deleted = true; d.updatedAt = now(); saveEst(); renderHistory(); scheduleSync(); return; }
    const r = e.target.closest('.hrow'); if (!r) return;
    S.doc = JSON.parse(JSON.stringify(S.est.find(d => d.id === r.dataset.id))); loadDocToForm(); renderHistory(); window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  window.addEventListener('online', () => scheduleSync(500));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleSync(600); });
}
function pickTA(n) {
  const it = S.taList[n]; if (!it) return;
  if (!hasPrice(it)) toast('No list price for this item – enter a rate in the line');
  addToDoc(it); $('#eq').value = ''; $('#eqResults').hidden = true; $('#eq').focus();
}

init();
