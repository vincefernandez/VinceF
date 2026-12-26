/**
 * BILLS TRACKER
 * A private phone app + email checker for your bills.
 * Data lives in your Google Sheet. This script runs only in your own Google account.
 *
 * It only READS email from the senders listed in SENDERS, and only SENDS reminders to you.
 * Run "setup" once, then deploy as a web app (Execute as: Me, Who has access: Only myself).
 */
/* >>> RUN THIS ONE: choose "setup" in the function list, then click Run. <<< */
function setup() {
  PropertiesService.getScriptProperties().deleteProperty('setupVersion');
  const n = checkEmails();
  console.log('SETUP FINISHED, version ' + VERSION + '. Inbox: ' + Session.getEffectiveUser().getEmail() + '. New emails read: ' + n + '. Sheet: ' + ss_().getUrl() + ' Next: Deploy > New deployment > Web app.');
}

const VERSION = '1.0';
const SHEET_ID = ''; // Leave empty: setup creates a new Google Sheet for you. Or paste the ID of your own.
const TZ = 'Asia/Manila';
const SENDERS = ['maribank.com.ph', 'pldt.com.ph', 'meralco.com.ph', 'mail.shopee.ph'];

const TABS = {
  'Bills': ['ID', 'Bill', 'Due', 'Amount', 'Amount is', 'Status', 'Paid on', 'Paid amount', 'Paid with', 'Note'],
  'Bill Setup': ['Bill', 'Type', 'Due day', 'Fixed amount', 'Last due', 'Auto mark paid', 'Match words'],
  'Card Purchases': ['ID', 'Date', 'Merchant', 'Amount', 'Due', 'Source'],
  'SPayLater Items': ['ID', 'Date', 'Item', 'Amount', 'Months', 'First due', 'Source'],
  'SPayLater Bills': ['Due', 'Amount', 'As of', 'Final'],
  'Email Log': ['Received', 'From', 'Subject', 'Amount', 'Result', 'State', 'Message ID'],
  'Settings': ['Setting', 'Value', 'What it does'],
  'Widget': ['Item', 'Value']
};
const DATE_COLS = { 'Due': 'yyyy-mm-dd', 'Paid on': 'yyyy-mm-dd', 'Last due': 'yyyy-mm-dd', 'First due': 'yyyy-mm-dd',
  'Date': 'yyyy-mm-dd hh:mm', 'As of': 'yyyy-mm-dd hh:mm', 'Received': 'yyyy-mm-dd hh:mm' };
const WIDE = { 'Item': 220, 'Merchant': 220, 'Subject': 300, 'Result': 330, 'From': 210, 'What it does': 480, 'Setting': 180, 'Value': 260, 'Note': 200, 'Match words': 180, 'Received': 140, 'Date': 140, 'As of': 140 };
const NUM_COLS = ['Amount', 'Paid amount', 'Fixed amount', 'Months', 'Due day'];
const DEFAULTS = [
  ['Card alert amount', 5000, 'Warn when purchases for one card bill reach this amount. 0 = off'],
  ['Card cut-off day', 15, 'Last day of each card billing period'],
  ['Card days to due', 20, 'Days from cut-off to due date (Dec 15 + 20 = Jan 4)'],
  ['SPayLater billing day', 25, 'Orders completed from this day go to the following bill'],
  ['SPayLater due day', 5, 'Day of the month SPayLater is due'],
  ['SPayLater usual', 0, 'Your usual monthly SPayLater bill, shown beside the forecast. 0 = off'],
  ['Remind days before', 3, 'Email reminder this many days before a due date'],
  ['Remind on due date', 'Yes', 'Yes or No'],
  ['Remind when overdue', 'Yes', 'Yes or No. Sent daily until marked paid'],
  ['Accept short by', 5, 'A payment short by up to this amount still counts as Paid'],
  ['Show in Google Calendar', 'Yes', 'Yes or No. Puts unpaid bills in a calendar named Bills Tracker, for the home screen widget'],
  ['Show total on today', 'No', 'Yes or No. Adds one line with the total left to pay on the current day in Google Calendar'],
  ['Card so far in calendar', 'Today', 'Today, Due date or Off. Where the widget shows the next credit card bill while it is building up'],
  ['Bills paid in parts', 'Electricity, Water', 'After a part payment, the balance of these bills joins the next bill instead of going overdue'],
  ['Read emails from', '2027-01-01', 'The email check ignores anything older']
];

/* First-run examples. Edit them in the Bill Setup tab. Types: Bill, Card, SPayLater, Loan. */
const SAMPLE_SETUP = [
  ['Electricity', 'Bill', 2, 'meralco, manila electric'], ['Water', 'Bill', 20, 'maynilad, manila water'], ['Internet', 'Bill', 5, 'pldt'],
  ['Credit card', 'Card', '', ''], ['SPayLater', 'SPayLater', 5, '']
];

/* ---------- dates: always 'yyyy-mm-dd' text, so time zones cannot shift a day ---------- */
function now_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'); }
function today_() { return now_().slice(0, 10); }
function pad_(n) { return (n < 10 ? '0' : '') + n; }
function utc_(d) { const p = d.slice(0, 10).split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]); }
function iso_(ms) { return new Date(ms).toISOString().slice(0, 10); }
function addDays_(d, n) { return iso_(utc_(d) + n * 86400000); }
function diff_(a, b) { return Math.round((utc_(a) - utc_(b)) / 86400000); }
function ymd_(y, m, day) { // m may overflow; day is clamped to the month's last day
  const t = new Date(Date.UTC(y, m - 1, 1)); const Y = t.getUTCFullYear(), M = t.getUTCMonth();
  return Y + '-' + pad_(M + 1) + '-' + pad_(Math.min(day, new Date(Date.UTC(Y, M + 1, 0)).getUTCDate()));
}
function addMonths_(d, n, day) { return ymd_(+d.slice(0, 4), +d.slice(5, 7) + n, day || +d.slice(8, 10)); }
function round_(n) { return Math.round((Number(n) + Number.EPSILON) * 100) / 100; }
function num_(x) { const n = typeof x === 'number' ? x : parseFloat(String(x).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? round_(n) : 0; }
function peso_(n) { const p = Math.abs(round_(n)).toFixed(2).split('.'); return (n < 0 ? '-' : '') + '₱' + p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + p[1]; }
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function wordDate_(s) { // "January 5, 2027" or "02 January 2027"
  let m = /([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})/.exec(s); let mon, d, y;
  if (m) { mon = m[1]; d = m[2]; y = m[3]; } else { m = /(\d{1,2}) ([A-Za-z]{3,9})\.?,? (\d{4})/.exec(s); if (!m) return ''; d = m[1]; mon = m[2]; y = m[3]; }
  const k = MON[mon.slice(0, 3).toLowerCase()]; return k ? y + '-' + pad_(k) + '-' + pad_(+d) : '';
}
function nice_(d) { return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+d.slice(5, 7) - 1] + ' ' + (+d.slice(8, 10)); }

/* ---------- sheet access ---------- */
let SS_ = null;
function ss_() {
  if (SS_) return SS_;
  const props = PropertiesService.getScriptProperties(), id = SHEET_ID || props.getProperty('sheetId');
  if (id) return (SS_ = SpreadsheetApp.openById(id));
  SS_ = SpreadsheetApp.create('Bills Tracker'); props.setProperty('sheetId', SS_.getId()); return SS_;
}
let CACHE_ = {};
function read_(tab) { return (CACHE_[tab] || (CACHE_[tab] = load_(tab))).map((o) => Object.assign({}, o)); }
function drop_(tab, row) { delete CACHE_[tab]; ss_().getSheetByName(tab).deleteRow(row); }
function load_(tab) {
  const sh = ss_().getSheetByName(tab), r = sh.getDataRange(), v = r.getValues(), d = r.getDisplayValues(), head = d[0];
  const out = [];
  for (let i = 1; i < v.length; i++) {
    if (!d[i].join('')) continue;
    const o = { _row: i + 1 };
    head.forEach((h, c) => { if (h) o[h] = DATE_COLS[h] ? d[i][c] : (NUM_COLS.indexOf(h) >= 0 ? (d[i][c] === '' ? '' : num_(v[i][c])) : d[i][c]); });
    out.push(o);
  }
  return out;
}
function safe_(x) { return typeof x === 'string' && /^[=+\-@]/.test(x) ? "'" + x : (x === undefined || x === null ? '' : x); }
function row_(tab, o) { return TABS[tab].map((h) => (o[h] && (h === 'Message ID' || (tab === 'Settings' && /^\d{4}-\d\d-\d\d$/.test(o[h]))) ? "'" + o[h] : safe_(o[h]))); }
function save_(tab, o) { delete CACHE_[tab]; ss_().getSheetByName(tab).getRange(o._row, 1, 1, TABS[tab].length).setValues([row_(tab, o)]); }
function add_(tab, o) {
  delete CACHE_[tab];
  const sh = ss_().getSheetByName(tab); const at = sh.getLastRow() + 1;
  if (at > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 100);
  sh.getRange(at, 1, 1, TABS[tab].length).setValues([row_(tab, o)]); o._row = at; return o;
}
function id_(p) { return p + Utilities.getUuid().slice(0, 8); }
function settings_() {
  const s = {}; DEFAULTS.forEach((d) => { s[d[0]] = d[1]; });
  read_('Settings').forEach((r) => { if (r.Setting in s) s[r.Setting] = typeof s[r.Setting] === 'number' ? num_(r.Value) : r.Value; });
  return s;
}
function locked_(fn) { const l = LockService.getScriptLock(); l.waitLock(25000); CACHE_ = {}; try { ready_(); return fn(); } finally { SpreadsheetApp.flush(); l.releaseLock(); } }

/* Prepares tabs, settings and timers. Runs by itself the first time, whichever button is used first. */
function ready_() {
  const props = PropertiesService.getScriptProperties(); if (props.getProperty('setupVersion') === VERSION) return;
  const book = ss_();
  Object.keys(TABS).forEach((t) => {
    const want = TABS[t]; let sh = book.getSheetByName(t); if (!sh) sh = book.insertSheet(t);
    const have = sh.getRange(1, 1, 1, want.length).getDisplayValues()[0];
    if (have.join('|') !== want.join('|')) {
      if (have.some((h) => want.indexOf(h) >= 0)) throw new Error('The "' + t + '" tab has different column names. Expected: ' + want.join(', '));
      if (have.join('')) sh.insertRowBefore(1); // data is sitting where the titles belong
      sh.getRange(1, 1, 1, want.length).setValues([want]);
    }
    want.forEach((h, i) => { const r = sh.getRange(2, i + 1, Math.max(1, sh.getMaxRows() - 1), 1);
      if (DATE_COLS[h]) r.setNumberFormat(DATE_COLS[h]); else if (h === 'Message ID' || h === 'ID') r.setNumberFormat('@'); else if (/amount/i.test(h) && h !== 'Amount is') r.setNumberFormat('#,##0.00');
      sh.setColumnWidth(i + 1, WIDE[h] || 110); });
    sh.getRange(1, 1, 1, want.length).setFontWeight('bold').setBackground('#1F2A44').setFontColor('#FFFFFF'); sh.setFrozenRows(1);
  });
  CACHE_ = {};
  const have = read_('Settings').map((r) => r.Setting);
  DEFAULTS.forEach((d) => { if (have.indexOf(d[0]) < 0) add_('Settings', { Setting: d[0], Value: d[0] === 'Read emails from' ? addDays_(today_(), -7) : d[1], 'What it does': d[2] }); });
  if (!read_('Bill Setup').length) SAMPLE_SETUP.forEach((x) => add_('Bill Setup', { Bill: x[0], Type: x[1], 'Due day': x[2], 'Auto mark paid': 'Yes', 'Match words': x[3] }));
  ScriptApp.getProjectTriggers().forEach((t) => { if (['checkEmails', 'dailyReminder'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('checkEmails').timeBased().everyMinutes(30).create();
  ScriptApp.newTrigger('dailyReminder').timeBased().atHour(8).everyDays(1).inTimezone(TZ).create();
  props.setProperty('setupVersion', VERSION);
}

/* ---------- money rules ---------- */
function cardDue_(date, s) {
  const cut = +date.slice(8, 10) <= s['Card cut-off day'] ? addMonths_(date, 0, s['Card cut-off day']) : addMonths_(date, 1, s['Card cut-off day']);
  return addDays_(cut, s['Card days to due']);
}
function splFirstDue_(date, s) { return addMonths_(date, +date.slice(8, 10) < s['SPayLater billing day'] ? 1 : 2, s['SPayLater due day']); }
function parts_(amount, months) { // equal parts, the last one takes the leftover centavos
  const each = Math.floor(round_(amount) * 100 / months + 1e-6) / 100, a = []; for (let i = 0; i < months - 1; i++) a.push(each);
  a.push(round_(amount - each * (months - 1))); return a;
}
function splAmount_(due, items, bases) {
  const base = bases.filter((b) => b.Due === due)[0];
  let t = base ? base.Amount || 0 : 0;
  if (base && base.Final === 'Yes') return { amount: round_(t), final: true };
  items.forEach((it) => {
    if (!(it.Months > 0) || !it['First due']) return;
    if (base && it.Date <= base['As of']) return; // already inside the amount copied from Shopee
    parts_(it.Amount, it.Months).forEach((p, i) => { if (addMonths_(it['First due'], i) === due) t += p; });
  });
  return { amount: round_(t), final: false };
}
function cardTotal_(due, purchases) { return round_(purchases.filter((p) => p.Due === due).reduce((t, p) => t + (p.Amount || 0), 0)); }

/* Makes sure every monthly bill has its next row, up to 35 days ahead. */
function ensureBills_(s) {
  const today = today_(), bills = read_('Bills');
  read_('Bill Setup').forEach((b) => {
    let due;
    if (b.Type === 'One time') return;
    if (b.Type === 'Card') {
      due = [-1, 0, 1].map((n) => addDays_(addMonths_(today, n, s['Card cut-off day']), s['Card days to due'])).filter((d) => d >= today)[0];
    } else {
      const day = b.Type === 'SPayLater' ? s['SPayLater due day'] : b['Due day'];
      if (!day) return;
      due = addMonths_(today, 0, day); if (due < today) due = addMonths_(today, 1, day);
    }
    if (diff_(due, today) > 35 || (b['Last due'] && due > b['Last due'])) return;
    const mine = bills.filter((x) => x.Bill === b.Bill);
    if (mine.some((x) => Math.abs(diff_(x.Due, due)) <= 12)) return;
    const last = mine.sort((x, y) => (x.Due < y.Due ? 1 : -1))[0];
    const fixed = b['Fixed amount'];
    add_('Bills', { ID: id_('B'), Bill: b.Bill, Due: due, Amount: fixed || (b.Type === 'Bill' && last ? last['Paid amount'] || last.Amount : 0),
      'Amount is': fixed ? 'Final' : (b.Type === 'Bill' ? 'Waiting' : 'Estimate'), Status: 'Not Paid' });
  });
}

/* ---------- reading emails ---------- */
function clean_(t) { return String(t || '').replace(/&nbsp;|\u00a0/g, ' ').replace(/[*_|]/g, ' ').replace(/\s+/g, ' ').trim(); }
function find_(re, t) { const m = re.exec(t); return m ? m[1].trim() : ''; }
const AMT = '(?:PHP|Php|₱|P)\\s*([\\d,]+\\.\\d{2})';
function parseEmail_(from, subject, body) {
  const t = clean_(body), f = String(from).toLowerCase();
  const dom = (d) => new RegExp('[@.]' + d.replace(/\./g, '\\.') + '>?\\s*$').test(f);
  if (dom('maribank.com.ph')) {
    const buy = find_(new RegExp('Transaction Amount\\s*:?\\s*' + AMT), t);
    if (/credit card transaction/i.test(subject) && buy) return { kind: 'cardBuy', amount: num_(buy), merchant: find_(/Merchant\s*:?\s*(.+?)\s*(?:Please save|If unauthorized|$)/, t).slice(0, 60) };
    if (/credit bill/i.test(subject) && /repa(yment|id)/i.test(subject + t)) {
      const a = find_(new RegExp('amounting to\\s*' + AMT), t) || find_(new RegExp(AMT), t);
      if (a) return { kind: 'cardPaid', amount: num_(a), full: /full/i.test(subject) };
    }
    const paid = find_(new RegExp('Payment amount\\s*:?\\s*' + AMT, 'i'), t);
    if (paid && /success/i.test(subject + t)) return { kind: 'bankPaid', amount: num_(paid), payee: find_(/Paid to\s*:?\s*(.+?)\s*Payment amount/i, t).slice(0, 60) };
    return { kind: 'other', why: 'Not a bill payment or card purchase' };
  }
  if (dom('pldt.com.ph')) {
    const paid = find_(/Amount Paid\s*:?\s*(?:Php|PHP|₱)\s*([\d,]+\.\d{2})/i, t);
    if (paid) {
      const d = /Transaction Date\s*:?\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t); // PLDT writes month/day/year
      return { kind: 'billerPaid', words: 'pldt', amount: num_(paid), ok: /SUCCESSFUL/i.test(find_(/Payment Status\s*:?\s*(.{0,30})/i, t)),
        date: d ? d[3] + '-' + pad_(+d[1]) + '-' + pad_(+d[2]) : '', method: /Payment Type\s*:?\s*CREDIT CARD/i.test(t) ? 'Credit card' : '' };
    }
    const due = wordDate_(find_(/Due Date\s*:?\s*(.{0,24})/, t)), amt = find_(/Total Amount Due\s*:?\s*(?:PHP|₱)?\s*([\d,]+\.\d{2})/i, t);
    if (due && amt) return { kind: 'newBill', words: 'pldt', amount: num_(amt), due: due };
    return { kind: 'other', why: 'PLDT message with no bill or payment' };
  }
  if (dom('meralco.com.ph')) {
    const due = wordDate_(find_(/Due Date\s*:?\s*(.{0,24})/i, t)), amt = find_(/Current Amount Due\s*:?\s*(?:PHP|₱)?\s*([\d,]+\.\d{2})/i, t);
    if (due && amt) return { kind: 'newBill', words: 'meralco', amount: num_(amt), due: due };
    const paid = find_(new RegExp(AMT), t);
    if (paid && /payment|paid/i.test(subject + ' ' + t) && /received|success|posted|confirm|thank you/i.test(subject + ' ' + t)) return { kind: 'billerPaid', words: 'meralco', amount: num_(paid), ok: true, date: '', method: '' };
    return { kind: 'other', why: 'Meralco message with no bill or payment' };
  }
  if (dom('mail.shopee.ph')) {
    const total = find_(/Total Payment\s*:?\s*₱?\s*([\d,]+\.\d{2})/i, t), order = find_(/order\s*#?([A-Z0-9]{10,20})/i, subject);
    if (/has been delivered/i.test(subject) && total && order) return { kind: 'order', amount: num_(total), order: order, item: (find_(/\b1\. (.+?)\s*(?:Variation|Quantity)\s*:/, t) || 'Shopee order').slice(0, 60) };
    return { kind: 'other', why: 'Shopee message, not a delivered order' };
  }
  return { kind: 'other', why: 'Unknown sender' };
}

function billsFor_(words) {
  const w = String(words).toLowerCase();
  return read_('Bill Setup').filter((b) => b['Match words'] && b['Match words'].toLowerCase().split(',').some((x) => x.trim() && w.indexOf(x.trim()) >= 0));
}
/* Bank and biller may both write about one payment. Count it once. */
function alreadyPaid_(names, amount, date) {
  return read_('Bills').filter((b) => names.indexOf(b.Bill) >= 0 && b.Status === 'Paid' && b['Paid on'] && Math.abs((b['Paid amount'] || 0) - amount) < 0.01 && Math.abs(diff_(b['Paid on'], date)) <= 5)[0];
}
function setPaid_(b, amount, date, how) { b.Status = 'Paid'; b['Paid on'] = date; b['Paid amount'] = amount; b['Paid with'] = how || ''; save_('Bills', b); }
function amountNow_(b) {
  if (b['Amount is'] !== 'Estimate') return b.Amount || 0;
  const t = (read_('Bill Setup').filter((x) => x.Bill === b.Bill)[0] || {}).Type;
  return t === 'Card' ? cardTotal_(b.Due, read_('Card Purchases')) : t === 'SPayLater' ? splAmount_(b.Due, read_('SPayLater Items'), read_('SPayLater Bills')).amount : b.Amount || 0;
}
function inParts_(name, s) { return String(s['Bills paid in parts']).toLowerCase().split(',').some((x) => x.trim() === name.toLowerCase()); }
/* Part payment. For bills paid in parts, the payment is kept as its own Paid row and the balance joins the next bill.
   For every other bill, the rest simply stays due on the same date. */
function payPart_(b, amount, date, how, s) {
  const left = round_(amountNow_(b) - amount), from = b.Due, u = { paid: '', other: '' };
  if (!inParts_(b.Bill, s)) { b.Amount = left; b['Amount is'] = 'Final'; b.Note = peso_(amount) + ' paid ' + nice_(date); save_('Bills', b); return u; }
  const day = (read_('Bill Setup').filter((x) => x.Bill === b.Bill)[0] || {})['Due day'] || +from.slice(8, 10), today = today_();
  let next = b['Amount is'] === 'Balance' && from >= today ? from : addMonths_(from, 1, day); while (next < today) next = addMonths_(next, 1, day);
  const other = read_('Bills').filter((x) => x.Bill === b.Bill && x.ID !== b.ID && x.Status !== 'Paid' && Math.abs(diff_(x.Due, next)) <= 15)[0];
  b.Amount = left; b.Due = next; b['Amount is'] = 'Balance'; b.Note = 'balance after ' + peso_(amount) + ' paid ' + nice_(date);
  if (other) { u.other = JSON.stringify(other); b.Due = other.Due; if (other['Amount is'] !== 'Waiting') { b.Amount = round_(left + (other.Amount || 0)); b['Amount is'] = 'Final'; b.Note = 'includes ' + peso_(left) + ' old balance'; } }
  save_('Bills', b);
  if (other) drop_('Bills', other._row);
  u.paid = add_('Bills', { ID: id_('B'), Bill: b.Bill, Due: from, Amount: amount, 'Amount is': 'Final', Status: 'Paid', 'Paid on': date, 'Paid amount': amount, 'Paid with': how || '', Note: 'part payment' }).ID;
  return u;
}
function addCharge_(b, amount, due) { const old = b.Amount || 0; b.Amount = round_(old + amount); b.Due = due; b['Amount is'] = 'Final'; b.Note = 'includes ' + peso_(old) + ' old balance'; save_('Bills', b); }
function cardMatch_(amount, date) { return read_('Card Purchases').some((p) => Math.abs(p.Amount - amount) < 0.01 && Math.abs(diff_(p.Date, date)) <= 2); }

/* Returns {result, state}. State: Done, Review or Ignored. */
function applyEmail_(e, when, s) {
  const date = when.slice(0, 10), tol = s['Accept short by'];
  const live = (names) => { const items = read_('SPayLater Items'), bases = read_('SPayLater Bills'), buys = read_('Card Purchases'), type = {};
    read_('Bill Setup').forEach((x) => { type[x.Bill] = x; });
    return read_('Bills').filter((b) => names.indexOf(b.Bill) >= 0 && b.Status !== 'Paid' && diff_(b.Due, date) <= 45).map((b) => { const t = type[b.Bill] || {}; b._auto = t['Auto mark paid'] !== 'No';
      if (b['Amount is'] === 'Estimate') { b._est = true; if (t.Type === 'SPayLater') { const a = splAmount_(b.Due, items, bases); b.Amount = a.amount; b._est = !a.final; } if (t.Type === 'Card') b.Amount = cardTotal_(b.Due, buys); }
      return b; }).sort((x, y) => (x.Due < y.Due ? -1 : 1)); };

  if (e.kind === 'cardBuy') {
    const due = cardDue_(date, s);
    add_('Card Purchases', { ID: id_('C'), Date: when, Merchant: e.merchant || 'Card purchase', Amount: e.amount, Due: due, Source: 'Email' });
    read_('Bills').forEach((b) => { if (b.Status === 'Paid' && !b['Paid with'] && b['Paid on'] && Math.abs((b['Paid amount'] || 0) - e.amount) < 0.01 && Math.abs(diff_(b['Paid on'], date)) <= 2) { b['Paid with'] = 'Credit card'; save_('Bills', b); } });
    return { result: 'Card purchase added: ' + (e.merchant || 'no merchant') + ', due ' + nice_(due), state: 'Done' };
  }
  if (e.kind === 'cardPaid') {
    const names = read_('Bill Setup').filter((b) => b.Type === 'Card').map((b) => b.Bill);
    if (alreadyPaid_(names, e.amount, date)) return { result: 'Card payment already recorded', state: 'Done' };
    const c = live(names).filter((b) => addDays_(b.Due, -s['Card days to due']) < date)[0];
    if (!c) return { result: 'Card payment found, but no card bill is open', state: 'Review' };
    if (!c._auto) return { result: 'Card payment found. Auto mark paid is off', state: 'Review' };
    if (e.full || e.amount >= c.Amount - tol) { setPaid_(c, e.amount, date, 'MariBank'); return { result: c.Bill + ' due ' + nice_(c.Due) + ' marked paid', state: 'Done' }; }
    return { result: 'Card payment is ' + peso_(c.Amount - e.amount) + ' less than the bill', state: 'Review' };
  }
  if (e.kind === 'newBill') {
    const b = billsFor_(e.words)[0]; if (!b) return { result: 'New bill, but no matching bill in Bill Setup', state: 'Ignored' };
    const mine = read_('Bills').filter((x) => x.Bill === b.Bill);
    const x = mine.filter((r) => r.Due === e.due)[0] || mine.filter((r) => r['Amount is'] === 'Waiting' && r.Status !== 'Paid' && Math.abs(diff_(r.Due, e.due)) <= 15)[0];
    const bal = mine.filter((r) => r['Amount is'] === 'Balance' && r.Status !== 'Paid' && Math.abs(diff_(r.Due, e.due)) <= 15)[0];
    if (bal) { addCharge_(bal, e.amount, e.due); return { result: b.Bill + ' bill: ' + peso_(e.amount) + ' plus old balance = ' + peso_(bal.Amount) + ', due ' + nice_(e.due), state: 'Done' }; }
    if (x) { if (x.Status !== 'Paid' && x['Amount is'] === 'Final' && x.Amount > e.amount) return { result: b.Bill + ' email says ' + peso_(e.amount) + '. Kept your higher amount of ' + peso_(x.Amount), state: 'Done' };
      if (x.Status !== 'Paid') { x.Due = e.due; x.Amount = e.amount; x['Amount is'] = 'Final'; save_('Bills', x); } }
    else add_('Bills', { ID: id_('B'), Bill: b.Bill, Due: e.due, Amount: e.amount, 'Amount is': 'Final', Status: 'Not Paid' });
    return { result: b.Bill + ' bill: ' + peso_(e.amount) + ' due ' + nice_(e.due), state: 'Done' };
  }
  if (e.kind === 'billerPaid' || e.kind === 'bankPaid') {
    if (e.kind === 'billerPaid' && !e.ok) return { result: 'Payment was not successful', state: 'Review' };
    const on = e.date || date, how = e.kind === 'bankPaid' ? 'MariBank' : (e.method || (cardMatch_(e.amount, on) ? 'Credit card' : ''));
    const shopee = e.kind === 'bankPaid' && /shopee|spaylater|sloan/i.test(e.payee);
    const setup = shopee ? read_('Bill Setup').filter((b) => b.Type === 'SPayLater' || b.Type === 'Loan') : billsFor_(e.kind === 'bankPaid' ? e.payee : e.words);
    const names = setup.map((b) => b.Bill);
    if (!names.length) return { result: 'Paid to ' + (e.payee || 'someone') + ', not one of your bills', state: 'Ignored' };
    const dup = alreadyPaid_(names, e.amount, on);
    if (dup) { if (!dup['Paid with'] && how) { dup['Paid with'] = how; save_('Bills', dup); } return { result: 'Same payment as ' + dup.Bill + ', counted once', state: 'Done' }; }
    const open = live(names), exact = open.filter((b) => Math.abs(b.Amount - e.amount) < 0.01), near = open.filter((b) => b.Amount - e.amount <= tol && e.amount - b.Amount <= tol);
    let hit = exact[0] || near[0];
    const first = open[0];
    if (!hit && !shopee && first && first._auto && inParts_(first.Bill, s) && e.amount < first.Amount - tol) { payPart_(first, e.amount, on, how, s); return { result: first.Bill + ' part payment. Balance ' + peso_(first.Amount) + ', due ' + nice_(first.Due), state: 'Done' }; }
    if (!hit && !shopee) hit = open.filter((b) => b['Amount is'] === 'Waiting' || e.amount >= b.Amount)[0];
    if (hit) {
      if (!hit._auto) return { result: hit.Bill + ' payment found. Auto mark paid is off', state: 'Review' };
      setPaid_(hit, e.amount, on, how); return { result: hit.Bill + ' due ' + nice_(hit.Due) + ' marked paid', state: 'Done' };
    }
    if (shopee && e.amount < 1000 && !open.some((b) => Math.abs(b.Amount - e.amount) < b.Amount * 0.2)) return { result: 'Looks like a Shopee purchase, not a bill', state: 'Ignored' };
    if (!open.length) return { result: 'Payment to ' + (e.payee || names[0]) + ', but no bill is open', state: 'Review' };
    return { result: shopee ? 'Shopee payment does not match SPayLater or SLoan' : names[0] + ' payment is less than the bill', state: 'Review' };
  }
  if (e.kind === 'order') {
    const seen = read_('SPayLater Items').some((i) => i.Source === 'Order ' + e.order);
    if (seen) return { result: 'Order already added', state: 'Done' };
    const asOf = read_('SPayLater Bills').map((b) => b['As of']).filter(String).sort()[0] || '';
    if (asOf && when <= asOf) return { result: 'Delivered before your My Bills amounts, assumed already included', state: 'Done' };
    add_('SPayLater Items', { ID: id_('S'), Date: when, Item: e.item, Amount: e.amount, Months: '', 'First due': '', Source: 'Order ' + e.order });
    return { result: 'Shopee order added: ' + e.item, state: 'Done' };
  }
  return { result: e.why || 'Not used', state: 'Ignored' };
}

/* Runs every 30 minutes. */
function checkEmails() { return locked_(checkEmailsNow_); }
function checkEmailsNow_() {
  const s = settings_(), props = PropertiesService.getScriptProperties(), last = props.getProperty('lastCheck');
  ensureBills_(s);
  let since = s['Read emails from']; if (last && addDays_(last, -3) > since) since = addDays_(last, -3);
  const q = '{' + SENDERS.map((x) => 'from:' + x).join(' ') + '} after:' + addDays_(since, -1).replace(/-/g, '/');
  const seen = {}; read_('Email Log').forEach((r) => { seen[r['Message ID']] = 1; });
  const list = [];
  for (let at = 0; at < 500; at += 100) {
    const th = GmailApp.search(q, at, 100);
    th.forEach((t) => t.getMessages().forEach((m) => {
      const when = Utilities.formatDate(m.getDate(), TZ, 'yyyy-MM-dd HH:mm'), from = m.getFrom(), addr = (/<([^>]+)>/.exec(from) || [0, from])[1].toLowerCase();
      if (/^marketing@/.test(addr) || /\b(OTP|verify|verified|verification|password|log ?in)\b/i.test(m.getSubject())) return; // never read codes or ads
      if (when.slice(0, 10) >= since && !seen[m.getId()] && SENDERS.some((d) => new RegExp('[@.]' + d.replace(/\./g, '\\.') + '$').test(addr))) list.push({ m: m, when: when, from: addr });
    }));
    if (th.length < 100) break;
  }
  list.sort((a, b) => (a.when < b.when ? -1 : 1)).forEach((x) => {
    let r, e = {};
    const subject = x.m.getSubject();
    try { e = parseEmail_(x.from, subject, x.m.getPlainBody() || x.m.getBody().replace(/<[^>]+>/g, ' ')); r = applyEmail_(e, x.when, s); }
    catch (err) { r = { result: 'Could not read this email: ' + err.message, state: 'Review' }; }
    add_('Email Log', { Received: x.when, From: x.from, Subject: subject, Amount: e.amount || '', Result: r.result, State: r.state, 'Message ID': x.m.getId() });
  });
  props.setProperty('lastCheck', today_()); props.setProperty('lastCheckAt', now_());
  writeWidget_(view_());
  return list.length;
}

/* ---------- what the app shows ---------- */
function view_() {
  const s = settings_(), today = today_(), items = read_('SPayLater Items'), bases = read_('SPayLater Bills'), buys = read_('Card Purchases'), setup = read_('Bill Setup'), type = {};
  setup.forEach((b) => { type[b.Bill] = b; });
  const bills = read_('Bills').map((b) => {
    const t = type[b.Bill] || { Type: 'Bill' }; let amount = b.Amount || 0, st = b['Amount is'] || 'Final', extra = '';
    if (t.Type === 'Card' && st !== 'Final') amount = cardTotal_(b.Due, buys);
    if (t.Type === 'SPayLater' && st !== 'Final') { const a = splAmount_(b.Due, items, bases); amount = a.amount; if (a.final) st = 'Final'; }
    if (t.Type === 'Loan' && t['Last due']) { const n = (+t['Last due'].slice(0, 4) - +b.Due.slice(0, 4)) * 12 + (+t['Last due'].slice(5, 7) - +b.Due.slice(5, 7)) + 1; extra = n > 1 ? n + ' payments left' : 'Last payment'; }
    const paid = b.Status === 'Paid', days = diff_(b.Due, today);
    return { id: b.ID, bill: b.Bill, type: t.Type, due: b.Due, amount: paid ? b['Paid amount'] || amount : amount, state: paid ? 'Paid' : (days < 0 ? 'Overdue' : (st === 'Final' ? 'Not Paid' : st)),
      sure: st === 'Final' || st === 'Balance', parts: inParts_(b.Bill, s), part: b.Note === 'part payment', days: days, paid: paid, paidOn: b['Paid on'], paidWith: b['Paid with'], note: b.Note, extra: extra };
  }).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  const open = bills.filter((b) => !b.paid && (b.days <= 35 || b.state === 'Balance' || /old balance$/.test(b.note))), sum = (a) => round_(a.reduce((t, b) => t + b.amount, 0)), soon = open.filter((b) => b.days <= 10);
  const build = cardDue_(today, s), spent = cardTotal_(build, buys), cards = bills.filter((b) => b.type === 'Card');
  const firstSpl = addMonths_(today, +today.slice(8, 10) > s['SPayLater due day'] ? 1 : 0, s['SPayLater due day']);
  const months = []; for (let i = 0; i < 6; i++) { const d = addMonths_(firstSpl, i, s['SPayLater due day']), a = splAmount_(d, items, bases), row = bills.filter((b) => b.type === 'SPayLater' && b.due === d)[0]; months.push({ due: d, amount: row ? row.amount : a.amount, final: a.final || !!(row && row.paid), paid: !!(row && row.paid) }); }
  const log = read_('Email Log');
  return {
    today: today, settings: s, total: sum(open), openCount: open.length, estimated: sum(open.filter((b) => !b.sure)),
    soon: sum(soon), soonBy: soon.length ? soon[soon.length - 1].due : '',
    open: open, paid: bills.filter((b) => b.paid && b.days > -45).reverse(),
    askPaidWith: bills.filter((b) => b.paid && !b.paidWith && b.type === 'Bill' && b.paidOn && diff_(today, b.paidOn) <= 30),
    card: { due: build, cutoff: addDays_(build, -s['Card days to due']), spent: spent, alert: s['Card alert amount'], bills: cards.filter((b) => !b.paid && b.due !== build),
      buys: buys.filter((p) => p.Due === build).sort((a, b) => (a.Date < b.Date ? 1 : -1)).map((p) => ({ id: p.ID, date: p.Date, merchant: p.Merchant, amount: p.Amount, source: p.Source })) },
    spl: { months: months, usual: s['SPayLater usual'], ask: items.filter((i) => i.Months === '').map((i) => ({ id: i.ID, item: i.Item, amount: i.Amount, date: i.Date })),
      items: items.filter((i) => i.Months > 0 && addMonths_(i['First due'], i.Months - 1) >= today).reverse().map((i) => ({ id: i.ID, item: i.Item, amount: i.Amount, months: i.Months, first: i['First due'], each: parts_(i.Amount, i.Months)[0] })) },
    review: log.filter((l) => l.State === 'Review').map((l) => ({ id: l['Message ID'], when: l.Received, subject: l.Subject, amount: l.Amount, result: l.Result })),
    log: log.slice(-25).reverse().filter((l) => l.State !== 'Review').map((l) => ({ when: l.Received, subject: l.Subject, amount: l.Amount, result: l.Result, used: l.State === 'Done' })),
    health: { version: VERSION, inbox: Session.getEffectiveUser().getEmail(), auto: ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === 'checkEmails'), noEmail: setup.filter((b) => b.Type === 'Bill' && b['Match words'] && SENDERS.some((x) => b['Match words'].toLowerCase().split(',').some((w) => w.trim() && x.indexOf(w.trim()) >= 0)) && !log.some((l) => l.State !== 'Ignored' && l.Result.indexOf(b.Bill) >= 0)).map((b) => b.Bill) },
    lastCheck: PropertiesService.getScriptProperties().getProperty('lastCheckAt') || '',
    setup: setup.map((b) => ({ bill: b.Bill, type: b.Type, day: b['Due day'], auto: b['Auto mark paid'] !== 'No', hasEmail: b.Type !== 'Bill' || !!b['Match words'], parts: inParts_(b.Bill, s) }))
  };
}
/* A small, plain tab the home screen widget can read. */
function writeWidget_(v) {
  read_('Bills').forEach((b) => { if (b.Status !== 'Paid' && b['Amount is'] === 'Estimate') { const a = amountNow_(b); if (a !== b.Amount) { b.Amount = a; save_('Bills', b); } } }); // keeps the Sheet readable on its own
  const rows = [['Updated', now_()], ['Bills left', v.openCount], ['Total left', v.total], ['Due soon', v.soon], ['Due soon by', v.soonBy], ['Card building up', v.card.spent], ['Card bill due', v.card.due]];
  for (let i = 0; i < 5; i++) { const b = v.open[i]; rows.push(['Bill ' + (i + 1), b ? [b.bill, b.due, b.amount.toFixed(2), b.state].join(' ; ') : '']); }
  v.spl.months.forEach((x) => rows.push(["'" + x.due, x.amount]));
  const sh = ss_().getSheetByName('Widget'); if (sh.getMaxRows() < rows.length + 1) sh.insertRowsAfter(sh.getMaxRows(), rows.length);
  sh.getRange(2, 1, rows.length, 2).setValues(rows);
  calendar_(v);
}
/* Mirrors unpaid bills into a calendar named "Bills Tracker" so the Google Calendar widget can show them.
   It only ever changes events it created itself. A calendar problem never stops the app. */
function calendar_(v) {
  try {
    const props = PropertiesService.getScriptProperties(), old = JSON.parse(props.getProperty('calEvents') || '{}'), want = {};
    const next = now_().slice(11, 13) >= '21' ? addDays_(v.today, 1) : ''; // from 9 PM, tomorrow is prepared too, so phones have it before midnight
    if (v.settings['Show in Google Calendar'] === 'Yes') {
      if (v.settings['Show total on today'] === 'Yes') want.total = { d: v.today, t: v.openCount ? peso_(v.total) + ' left to pay (' + v.openCount + ' bill' + (v.openCount > 1 ? 's' : '') + ')' : 'All bills paid' };
      v.open.forEach((b) => { want[b.id] = { d: b.days < 0 ? v.today : b.due, t: (b.days < 0 ? 'OVERDUE ' : '') + b.bill + ' ' + peso_(b.amount) + (b.state === 'Balance' ? ' (balance)' : b.sure ? '' : ' (estimate)') };
        if (next && b.days <= 0) want[b.id + ':' + next] = { d: next, t: 'OVERDUE ' + b.bill + ' ' + peso_(b.amount) }; });
    }
    const c = v.card, spot = v.settings['Card so far in calendar'];
    if (v.settings['Show in Google Calendar'] === 'Yes' && c.spent > 0 && (spot === 'Today' || (spot === 'Due date' && !v.open.some((b) => b.type === 'Card' && b.due === c.due)))) {
      const t = 'Next card bill so far ' + peso_(c.spent) + (c.alert && c.spent >= c.alert ? ' OVER ALERT' : '');
      if (spot === 'Due date') want.card = { d: c.due, t: t };
      else [v.today, next].forEach((d) => { if (d && cardDue_(d, v.settings) === c.due) want['card:' + d] = { d: d, t: t + ' (due ' + nice_(c.due) + ')' }; });
    }
    const keys = Object.keys(Object.assign({}, old, want)).filter((k) => !old[k] || !want[k] || old[k].t !== want[k].t || old[k].d !== want[k].d);
    if (!keys.length) return;
    let cal = props.getProperty('calId') ? CalendarApp.getCalendarById(props.getProperty('calId')) : null;
    if (!cal) { if (!Object.keys(want).length) { props.deleteProperty('calEvents'); return; } Object.keys(old).forEach((k) => delete old[k]); cal = CalendarApp.createCalendar('Bills Tracker', { timeZone: TZ }); props.setProperty('calId', cal.getId()); return calendarSave_(cal, {}, want, Object.keys(want), props); }
    calendarSave_(cal, old, want, keys, props);
  } catch (e) { console.warn('Calendar was not updated: ' + e.message); }
}
function calendarSave_(cal, old, want, keys, props) {
  try {
    keys.forEach((k) => {
      const w = want[k], ev = old[k] ? cal.getEventById(old[k].id) : null;
      const day = w ? Utilities.parseDate(w.d + ' 12:00', Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm') : null;
      if (!w) { if (ev) { try { ev.deleteEvent(); } catch (e) { /* already removed by hand */ } } delete old[k]; return; }
      if (ev && old[k].d === w.d) { ev.setTitle(w.t); old[k].t = w.t; return; }
      if (ev) { try { ev.deleteEvent(); } catch (e) { /* already removed by hand */ } }
      old[k] = { id: cal.createAllDayEvent(w.t, day).getId(), d: w.d, t: w.t };
    });
  } finally { props.setProperty('calEvents', JSON.stringify(old)); }
}
function done_() { const v = view_(); writeWidget_(v); return v; }
function get_(tab, key, id) { const r = read_(tab).filter((x) => x[key] === id)[0]; if (!r) throw new Error('That item is no longer in the Sheet. Refresh and try again.'); return r; }
function okDate_(d) { if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error('Enter a valid date.'); return d; }
function okAmt_(a) { const n = num_(a); if (!(n > 0)) throw new Error('Enter an amount above zero.'); return n; }

/* ---------- buttons in the app ---------- */
function apiLoad() { return locked_(() => { ensureBills_(settings_()); return done_(); }); }
function apiCheck() { return locked_(() => { const n = checkEmailsNow_(); const v = view_(); v.message = n ? n + ' new email' + (n > 1 ? 's' : '') + ' read' : 'No new emails'; return v; }); }
function splItem_(b, amount, months, date) { const s = settings_(); return add_('SPayLater Items', { ID: id_('S'), Date: date === today_() ? now_() : date + ' 12:00', Item: b.Bill + ' bill', Amount: amount, Months: months, 'First due': splFirstDue_(date, s), Source: 'Bill ' + b.ID }); }
function dropItems_(b) { read_('SPayLater Items').filter((i) => i.Source === 'Bill ' + b.ID).reverse().forEach((i) => drop_('SPayLater Items', i._row)); }
function apiPay(id, p) { return locked_(() => { const s = settings_(), b = get_('Bills', 'ID', id), a = okAmt_(p.amount), d = okDate_(p.date); if (b.Status === 'Paid') return done_();
  const before = JSON.stringify(b), part = p.part && a < amountNow_(b); let item = null, u = { paid: '', other: '' };
  if (part) u = payPart_(b, a, d, p.how, s); else setPaid_(b, a, d, p.how);
  if (p.how === 'SPayLater') item = splItem_(u.paid ? { ID: u.paid, Bill: b.Bill } : b, a, Number(p.months) || 1, d);
  PropertiesService.getScriptProperties().setProperty('undo', JSON.stringify({ bill: before, item: item ? item.ID : '', paid: u.paid, other: u.other }));
  const v = done_(); v.undo = true; v.message = part ? (u.paid ? 'Saved. ' + b.Bill + ' balance is now ' + peso_(b.Amount) + ', due ' + nice_(b.Due) : 'Saved. ' + peso_(b.Amount) + ' left on ' + b.Bill) : b.Bill + ' marked paid'; return v; }); }
function apiUndo() { return locked_(() => { const props = PropertiesService.getScriptProperties(), u = JSON.parse(props.getProperty('undo') || 'null'); if (!u) throw new Error('Nothing to undo.');
  const old = JSON.parse(u.bill), b = get_('Bills', 'ID', old.ID); TABS['Bills'].forEach((h) => { b[h] = old[h]; }); save_('Bills', b);
  if (u.paid) { const x = read_('Bills').filter((r) => r.ID === u.paid)[0]; if (x) drop_('Bills', x._row); }
  if (u.other) add_('Bills', JSON.parse(u.other));
  if (u.item) { const i = read_('SPayLater Items').filter((x) => x.ID === u.item)[0]; if (i) drop_('SPayLater Items', i._row); }
  props.deleteProperty('undo'); const v = done_(); v.message = 'Undone'; return v; }); }
function apiNewCharge(id, amount, due) { return locked_(() => { const b = get_('Bills', 'ID', id); addCharge_(b, okAmt_(amount), okDate_(due)); return done_(); }); }
function apiPaidWith(id, how, months) { return locked_(() => { const b = get_('Bills', 'ID', id); dropItems_(b); b['Paid with'] = how; save_('Bills', b); if (how === 'SPayLater') splItem_(b, b['Paid amount'] || b.Amount, Number(months) || 1, b['Paid on']); return done_(); }); }
function apiUnpay(id) { return locked_(() => { const b = get_('Bills', 'ID', id); dropItems_(b);
  if (b.Note === 'part payment') { const o = read_('Bills').filter((x) => x.Bill === b.Bill && x.Status !== 'Paid').sort((x, y) => (x.Due < y.Due ? -1 : 1))[0]; if (o) { o.Amount = round_((o.Amount || 0) + (b['Paid amount'] || 0)); save_('Bills', o); drop_('Bills', b._row); return done_(); } }
  b.Status = 'Not Paid'; b['Paid on'] = b['Paid amount'] = b['Paid with'] = ''; save_('Bills', b); return done_(); }); }
function apiEdit(id, amount, due) { return locked_(() => { const b = get_('Bills', 'ID', id); b.Amount = okAmt_(amount); b.Due = okDate_(due); b['Amount is'] = 'Final'; b.Note = ''; save_('Bills', b); return done_(); }); }
function apiDelete(id) { return locked_(() => { const b = get_('Bills', 'ID', id); dropItems_(b); drop_('Bills', b._row); return done_(); }); }
function apiAddBill(p) { return locked_(() => { const name = clean_(p.name).slice(0, 40); if (!name) throw new Error('Enter a name.'); const d = okDate_(p.due), a = okAmt_(p.amount);
  if (!read_('Bill Setup').some((b) => b.Bill === name)) add_('Bill Setup', { Bill: name, Type: p.monthly ? 'Bill' : 'One time', 'Due day': +d.slice(8, 10), 'Auto mark paid': 'Yes', 'Match words': '' });
  add_('Bills', { ID: id_('B'), Bill: name, Due: d, Amount: a, 'Amount is': 'Final', Status: 'Not Paid' }); return done_(); }); }
function apiAddBuy(p) { return locked_(() => { const d = okDate_(p.date), s = settings_(); add_('Card Purchases', { ID: id_('C'), Date: d + ' 12:00', Merchant: clean_(p.name).slice(0, 60) || 'Card purchase', Amount: okAmt_(p.amount), Due: cardDue_(d, s), Source: 'Added by hand' }); return done_(); }); }
function apiDropBuy(id) { return locked_(() => { drop_('Card Purchases', get_('Card Purchases', 'ID', id)._row); return done_(); }); }
function apiPlan(id, months) { return locked_(() => { const i = get_('SPayLater Items', 'ID', id); i.Months = Number(months); i['First due'] = i.Months ? splFirstDue_(i.Date, settings_()) : ''; save_('SPayLater Items', i); return done_(); }); }
function apiUnplan(id) { return locked_(() => { const i = get_('SPayLater Items', 'ID', id); if (/^Bill /.test(i.Source)) throw new Error('Change this from the bill itself: open it under Paid and tap Not paid yet.'); i.Months = ''; i['First due'] = ''; save_('SPayLater Items', i); return done_(); }); }
function apiSpl(due, amount, final) { return locked_(() => { const r = read_('SPayLater Bills').filter((b) => b.Due === okDate_(due))[0] || { Due: due }; r.Amount = round_(Math.max(0, num_(amount))); r['As of'] = now_(); r.Final = final ? 'Yes' : 'No'; if (r._row) save_('SPayLater Bills', r); else add_('SPayLater Bills', r);
  read_('Bill Setup').filter((t) => t.Type === 'SPayLater').forEach((t) => read_('Bills').filter((b) => b.Bill === t.Bill && b.Due === due && b.Status !== 'Paid').forEach((b) => { b['Amount is'] = 'Estimate'; b.Note = ''; save_('Bills', b); }));
  return done_(); }); }
function apiReview(msgId, billId) { return locked_(() => { const l = get_('Email Log', 'Message ID', msgId);
  if (billId) { const b = get_('Bills', 'ID', billId), now = amountNow_(b), a = num_(l.Amount) || now, d = l.Received.slice(0, 10);
    if (a < now - settings_()['Accept short by']) { payPart_(b, a, d, /maribank/.test(l.From) ? 'MariBank' : '', settings_()); l.Result = 'Part payment for ' + b.Bill + '. ' + peso_(b.Amount) + ' left'; } else { setPaid_(b, a, d, /maribank/.test(l.From) ? 'MariBank' : ''); l.Result = b.Bill + ' due ' + nice_(b.Due) + ' marked paid by you'; }
    l.State = 'Done'; } else { l.Result = 'You said this is not a bill payment'; l.State = 'Ignored'; }
  save_('Email Log', l); return done_(); }); }
function apiSettings(p) { return locked_(() => { const rows = read_('Settings');
  Object.keys(p.values || {}).forEach((k) => { const d = DEFAULTS.filter((x) => x[0] === k)[0]; if (!d) return; let v = p.values[k];
    if (typeof d[1] === 'number') { v = num_(v); if (v < 0 || (/ day$/.test(k) && (v < 1 || v > 31)) || (k === 'Card days to due' && v > 60)) throw new Error('Check the value for ' + k + '.'); } else if (d[1] === 'Yes' || d[1] === 'No') v = v === 'No' ? 'No' : 'Yes'; else if (k === 'Card so far in calendar') v = ['Today', 'Due date', 'Off'].indexOf(v) >= 0 ? v : 'Today'; else if (k === 'Bills paid in parts') v = clean_(v).slice(0, 200); else okDate_(v);
    const r = rows.filter((x) => x.Setting === k)[0]; if (r) { r.Value = v; save_('Settings', r); } else add_('Settings', { Setting: k, Value: v, 'What it does': d[2] }); });
  Object.keys(p.auto || {}).forEach((n) => { const b = get_('Bill Setup', 'Bill', n); b['Auto mark paid'] = p.auto[n] ? 'Yes' : 'No'; save_('Bill Setup', b); });
  if (p.values && ('Card cut-off day' in p.values || 'Card days to due' in p.values)) { const s = settings_(); read_('Card Purchases').forEach((c) => { const d = cardDue_(c.Date, s); if (d !== c.Due) { c.Due = d; save_('Card Purchases', c); } }); }
  return done_(); }); }

/* ---------- daily reminder email, 8 AM ---------- */
function reminderText_(v) {
  const s = v.settings, line = (b) => '- ' + b.bill + ': ' + peso_(b.amount) + (b.sure ? '' : ' (estimate)') + ', due ' + nice_(b.due);
  const late = s['Remind when overdue'] === 'Yes' ? v.open.filter((b) => b.days < 0) : [], now = s['Remind on due date'] === 'Yes' ? v.open.filter((b) => b.days === 0) : [];
  const next = v.open.filter((b) => b.days > 0 && b.days === s['Remind days before']), out = [];
  if (late.length) out.push('OVERDUE\n' + late.map(line).join('\n'));
  if (now.length) out.push('DUE TODAY\n' + now.map(line).join('\n'));
  if (next.length) out.push('DUE IN ' + s['Remind days before'] + ' DAY' + (s['Remind days before'] === 1 ? '' : 'S') + '\n' + next.map(line).join('\n'));
  return { text: out.join('\n\n'), count: late.length + now.length + next.length };
}
function dailyReminder() {
  checkEmails(); const v = view_(), r = reminderText_(v), props = PropertiesService.getScriptProperties(), me = Session.getEffectiveUser().getEmail();
  let url = ''; try { url = ScriptApp.getService().getUrl() || ''; } catch (e) { url = ''; }
  if (r.count) MailApp.sendEmail(me, r.count + ' bill' + (r.count > 1 ? 's' : '') + ' to pay', r.text + (url ? '\n\nOpen the app: ' + url : ''));
  if (v.card.alert && v.card.spent >= v.card.alert && props.getProperty('cardAlert') !== v.card.due) {
    MailApp.sendEmail(me, 'Credit card alert: ' + peso_(v.card.spent) + ' so far', 'Purchases for the ' + nice_(v.card.due) + ' card bill reached ' + peso_(v.card.spent) + '. Your alert is set at ' + peso_(v.card.alert) + '.');
    props.setProperty('cardAlert', v.card.due);
  }
}

function doGet() {
  return HtmlService.createHtmlOutput(PAGE).setTitle('Bills Tracker').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* ---------- the app's screens ---------- */
const PAGE = String.raw`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Bills Tracker</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{--ink:#1B2233;--navy:#1F2A44;--navy2:#2A3757;--mut:#5B6475;--line:#E6E9F0;--bg:#F4F6FA}
*{box-sizing:border-box}
html,body{margin:0;background:var(--bg);color:var(--ink);font-family:Inter,system-ui,sans-serif;font-size:15px;line-height:1.4}
button,input,select{font:inherit;color:inherit}
button{cursor:pointer}
:focus-visible{outline:3px solid #7EA6EE;outline-offset:2px}
#app{max-width:520px;margin:0 auto;padding-bottom:92px;min-height:100vh}
header{background:var(--navy);color:#fff;padding:20px 20px 18px}
.top{display:flex;justify-content:space-between;align-items:center;gap:10px}
h1{margin:0;font-size:26px;line-height:1.2;letter-spacing:-.3px}
h2{margin:0;font-size:14px;font-weight:700;color:#3A4358}
.sub{font-size:14px;color:#C9D1E3}
.ico{width:44px;height:44px;border-radius:22px;border:1px solid #4A5878;background:var(--navy2);color:#fff;display:grid;place-items:center;padding:0}
.hero{background:var(--navy2);border-radius:16px;padding:16px;margin-top:16px}
.big{font-size:30px;font-weight:700;letter-spacing:-.5px;line-height:1.2;font-variant-numeric:tabular-nums}
.between{display:flex;justify-content:space-between;align-items:center;gap:10px}
main{padding:16px;display:flex;flex-direction:column;gap:18px}
section{display:flex;flex-direction:column;gap:8px}
.card{background:#fff;border-radius:14px;box-shadow:0 1px 2px rgba(31,42,68,.08);overflow:hidden}
.pad{padding:16px;display:flex;flex-direction:column;gap:12px}
.bill{width:100%;border:0;background:#fff;text-align:left;border-radius:14px;box-shadow:0 1px 2px rgba(31,42,68,.08);display:flex;align-items:stretch;overflow:hidden;padding:0;min-height:66px}
.bar{width:5px;flex:none}
.in{flex:1;min-width:0;padding:11px 14px;display:flex;justify-content:space-between;align-items:center;gap:10px}
.l{display:flex;flex-direction:column;gap:2px;min-width:0}
.r{display:flex;flex-direction:column;gap:4px;align-items:flex-end;flex:none}
.nm{font-size:16px;font-weight:600;overflow-wrap:anywhere}
.am{font-size:16px;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.s{font-size:13px;color:var(--mut)}
.pill{font-size:12px;font-weight:700;padding:3px 10px;border-radius:10px;white-space:nowrap}
.row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:11px 14px;border-top:1px solid var(--line);width:100%;background:none;border-left:0;border-right:0;border-bottom:0;text-align:left;min-height:52px}
.row:first-child{border-top:0}
.btn{min-height:46px;padding:0 16px;border-radius:12px;border:1px solid #C9D1E3;background:#fff;color:var(--navy);font-weight:600}
.btn.p{background:var(--navy);border-color:var(--navy);color:#fff}
.btn.d{color:#8F1D1D;border-color:#E3B4B4}
.btns{display:flex;gap:8px;flex-wrap:wrap}.btns>*{flex:1}
.g2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ask{background:#FFF1D6;border:1px solid #F0C879;color:#6B3F00;border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:12px}
.ask .btn{border-color:#D9A94A}
.track{height:8px;border-radius:4px;background:var(--line);overflow:hidden}.track>i{display:block;height:8px}
.seg{display:flex;gap:8px}.seg .btn{flex:1;border-radius:23px;padding:0 6px}.seg .on{background:var(--navy);color:#fff;border-color:var(--navy)}
.empty{padding:22px 16px;text-align:center;color:var(--mut)}
nav{position:fixed;left:0;right:0;bottom:0;background:#fff;border-top:1px solid #DDE2EC;display:flex;justify-content:center;padding-bottom:env(safe-area-inset-bottom);z-index:5}
nav button{flex:1;max-width:130px;height:66px;border:0;background:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;font-size:12px;font-weight:500;color:var(--mut)}
nav .on{color:var(--navy);font-weight:700}
label.f{display:flex;flex-direction:column;gap:6px;font-size:14px;font-weight:600}
input,select{height:46px;border:1px solid #8A93A6;border-radius:12px;padding:0 12px;font-size:16px;background:#fff;width:100%}
.set{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:8px 14px;border-top:1px solid var(--line);min-height:60px}.set:first-child{border-top:0}
.set input{width:104px;text-align:right;height:44px}
.sw{width:52px;height:44px;border:0;background:none;padding:0;flex:none;display:flex;align-items:center}
.sw i{width:52px;height:30px;border-radius:15px;background:#8A93A6;display:flex;padding:3px}.sw i::after{content:"";width:24px;height:24px;border-radius:12px;background:#fff}
.sw[aria-checked=true] i{background:#237A47;justify-content:flex-end}
dialog{border:0;padding:0;margin:auto auto 0;width:100%;max-width:520px;max-height:92vh;border-radius:20px 20px 0 0;color:var(--ink)}
dialog::backdrop{background:rgba(20,28,48,.5)}
.sheet{padding:20px 18px calc(20px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:14px}
.sheet h3{margin:0;font-size:19px}
.pick{border:1px solid #C9D1E3;background:#fff;border-radius:12px;min-height:46px;font-weight:600;padding:0 8px}.pick[aria-pressed=true]{background:var(--navy);color:#fff;border-color:var(--navy)}
#toast{position:fixed;left:16px;right:16px;bottom:84px;max-width:488px;margin:0 auto;background:var(--navy);color:#fff;border-radius:12px;padding:13px 16px;font-size:14px;font-weight:500;z-index:9;display:none}
#toast.bad{background:#8F1D1D}
#busy{position:fixed;top:0;left:0;right:0;height:4px;background:#5ED08A;z-index:20;display:none;animation:b 1s infinite alternate}@keyframes b{from{opacity:.3}}
@media (prefers-reduced-motion:reduce){#busy{animation:none}}
.err{color:#8F1D1D;font-weight:600;font-size:14px}.err:empty{display:none}
#toast button{background:none;border:1px solid #fff;color:#fff;border-radius:10px;min-height:38px;padding:0 14px;font-weight:700;margin-left:12px;float:right}
details{border-top:1px solid var(--line);padding:0 14px}details:first-child{border-top:0}summary{min-height:52px;display:flex;align-items:center;font-weight:600;cursor:pointer}summary::after{content:"+";margin-left:auto;font-size:20px;color:var(--mut)}details[open] summary::after{content:"–"}details p,details ol{margin:0 0 14px;color:#3A4358}details ol{padding-left:20px}details li{margin-bottom:6px}
.link{background:none;border:0;padding:0;min-height:44px;color:#24509E;font-weight:600}
</style></head><body>
<div id="busy" role="status" aria-label="Working"></div><div id="app"><header><h1>Bills</h1><span class="sub">Loading your bills…</span></header></div>
<nav id="nav" aria-label="Main"></nav><div id="toast" role="alert"></div><dialog id="dlg"><div class="sheet" id="sheet"></div></dialog>
<script>
(function(){
var D=null,tab='bills',seg='open',busy=false,draft=null,pend=null;
var $=function(i){return document.getElementById(i)};
var MN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function esc(x){return String(x==null?'':x).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function m(n){return '₱'+Number(n||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})}
function d(x){return x?MN[+x.slice(5,7)-1]+' '+(+x.slice(8,10)):''}
function dy(x){return d(x)+(D&&x.slice(0,4)!==D.today.slice(0,4)?', '+x.slice(0,4):'')}
var LOOK={'Paid':['#2E9E5B','#DDF3E4','#14532D'],'Overdue':['#C62828','#C62828','#FFFFFF'],'Not Paid':['#C62828','#FDE2E2','#8F1D1D'],'Estimate':['#2F66C4','#DCE8FB','#1D3F7A'],'Waiting':['#8A93A6','#E6E9F0','#3A4358'],'Balance':['#E08A00','#FFF1D6','#6B3F00']};
function label(b){return b.paid?(b.part?'Part paid':b.paidWith==='SPayLater'?'Paid by SPayLater':b.paidWith==='Credit card'?'Paid by card':'Paid'):(b.state==='Waiting'?'Waiting for bill':b.state)}
function pill(b){var l=LOOK[b.state];return '<span class="pill" style="background:'+l[1]+';color:'+l[2]+'">'+label(b)+'</span>'}
function when(b){if(b.paid)return 'Paid '+(b.paidOn?dy(b.paidOn):'')+' · due '+dy(b.due);var n=b.days;return (n<0?'Was due '+d(b.due):n===0?'Due today':n===1?'Due tomorrow':(b.state==='Balance'?'Next due ':'Due ')+dy(b.due))+(b.extra?' · '+b.extra:'')+(b.note?' · '+b.note:b.extra?'':b.state==='Waiting'?' · last amount shown':b.state==='Estimate'?' · confirm amount':'')}
function bill(b){return '<button class="bill" data-a="open" data-id="'+esc(b.id)+'"><span class="bar" style="background:'+LOOK[b.state][0]+'"></span><span class="in"><span class="l"><span class="nm">'+esc(b.bill)+'</span><span class="s">'+esc(when(b))+'</span></span><span class="r"><span class="am">'+m(b.amount)+'</span>'+pill(b)+'</span></span></button>'}
var I={bills:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',card:'<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15h4"/>',spl:'<path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8V7a3 3 0 0 1 6 0v1"/>',mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',set:'<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="3"/><circle cx="8" cy="17" r="3"/>',plus:'<path d="M12 5v14M5 12h14"/>',help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 17h.01"/>'};
function ic(n,z){z=z||22;return '<svg width="'+z+'" height="'+z+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+I[n]+'</svg>'}
function head(t,s){return '<header><div class="top"><div><h1>'+t+'</h1><div class="sub">'+s+'</div></div></div></header><main>'}

function asks(){var h='';
 D.askPaidWith.forEach(function(b){h+='<div class="ask"><div class="between"><div class="l"><b>How did you pay '+esc(b.bill)+'?</b><span>Paid '+d(b.paidOn)+'</span></div><b>'+m(b.amount)+'</b></div><div class="g2">'+
 [['SPayLater, 3 months','SPayLater',3],['SPayLater, next month','SPayLater',1],['Credit card','Credit card',0],['MariBank or other','MariBank',0]].map(function(o){return '<button class="btn" data-a="with" data-id="'+esc(b.id)+'" data-how="'+o[1]+'" data-n="'+o[2]+'">'+o[0]+'</button>'}).join('')+'</div></div>'});return h}

var V={
bills:function(){var n=D.review.length+D.spl.ask.length,paid=D.paid.filter(function(b){return b.days>-35}).length,all=D.openCount+paid;
 var h='<header><div class="top"><div><h1>Bills</h1><div class="sub">Next 35 days</div></div><div class="btns" style="flex:none;flex-wrap:nowrap"><button class="ico" data-a="tab" data-t="help" aria-label="How to use">'+ic('help',20)+'</button><button class="ico" data-a="tab" data-t="set" aria-label="Settings">'+ic('set',20)+'</button><button class="ico" data-a="addbill" aria-label="Add a bill">'+ic('plus',20)+'</button></div></div>'+
 '<div class="hero"><span style="font-size:13px;color:#C9D1E3">Left to pay</span><div class="big">'+m(D.total)+'</div>'+(D.soon?'<div style="font-size:14px;font-weight:600;color:#FFD48A;margin-top:4px">'+m(D.soon)+' of it by '+d(D.soonBy)+'</div>':'')+'<div class="between" style="font-size:13px;color:#C9D1E3;margin-top:10px"><span>'+D.openCount+' to pay</span><span>'+(D.estimated?m(D.estimated)+' is estimated':'All amounts final')+'</span></div></div></header><main>';
 if(n)h+='<button class="ask" style="flex-direction:row;align-items:center;width:100%;text-align:left;font-weight:600" data-a="tab" data-t="'+(D.review.length?'mail':'spl')+'">'+ic(D.review.length?'mail':'spl',20)+'<span style="flex:1">'+(D.review.length?D.review.length+' email'+(D.review.length>1?'s need':' needs')+' your review':D.spl.ask.length+' Shopee order'+(D.spl.ask.length>1?'s need':' needs')+' a payment plan')+'</span><b>Open</b></button>';
 h+=asks()+'<div class="seg"><button class="btn '+(seg==='open'?'on':'')+'" aria-pressed="'+(seg==='open')+'" data-a="seg" data-s="open">To pay '+D.openCount+'</button><button class="btn '+(seg==='paid'?'on':'')+'" aria-pressed="'+(seg==='paid')+'" data-a="seg" data-s="paid">Paid '+D.paid.length+'</button></div><section>';
 if(seg==='open'&&D.open.length){[['Overdue',function(b){return b.days<0},'#8F1D1D'],['Due by '+d(D.soonBy),function(b){return b.days>=0&&b.days<=10},'#7A4300'],['Later',function(b){return b.days>10},'#3A4358']].forEach(function(g){var x=D.open.filter(g[1]);if(x.length)h+='<h2 class="between" style="margin-top:6px;color:'+g[2]+'"><span>'+g[0]+'</span><span>'+m(x.reduce(function(t,b){return t+b.amount},0))+'</span></h2>'+x.map(bill).join('')});return h+'</section></main>'}
 var L=seg==='open'?D.open:D.paid;h+=L.length?L.map(bill).join(''):'<div class="card empty">'+(seg==='open'?'All paid. Nothing is due in the next 35 days.':'No paid bills yet.')+'</div>';return h+'</section></main>'},
card:function(){var c=D.card,p=c.alert?Math.min(100,Math.round(c.spent/c.alert*100)):0,over=c.alert&&c.spent>=c.alert;
 var h=head('Credit card','Cut-off every '+D.settings['Card cut-off day']+'th')+(c.bills.length?'<section><h2>To pay</h2>'+c.bills.map(bill).join('')+'</section>':'');
 h+='<section><h2>Building up</h2><div class="card"><div class="pad"><div class="between"><b>Due '+dy(c.due)+'</b><span class="pill" style="background:#DCE8FB;color:#1D3F7A">Estimate</span></div><div><div class="big">'+m(c.spent)+'</div><span class="s">Purchases up to '+dy(c.cutoff)+'</span></div>'+(c.alert?'<div class="track"><i style="width:'+p+'%;background:'+(over?'#C62828':'#2F66C4')+'"></i></div><span class="s" '+(over?'style="color:#8F1D1D;font-weight:600"':'')+'>'+(over?'You passed your '+m(c.alert)+' alert':m(c.alert-c.spent)+' left before your '+m(c.alert)+' alert')+'</span>':'')+'</div>'+
 (c.buys.length?c.buys.map(function(b){return '<button class="row" data-a="buy" data-id="'+esc(b.id)+'"><span class="l"><b style="font-weight:600;overflow-wrap:anywhere">'+esc(b.merchant)+'</b><span class="s">'+d(b.date)+' · '+(b.source==='Email'?'from bank email':'added by hand')+'</span></span><span class="am" style="font-size:15px">'+m(b.amount)+'</span></button>'}).join(''):'<div class="row s">No purchases yet for this bill.</div>')+'</div><button class="btn" data-a="addbuy">Add a purchase by hand</button></section>';return h+'</main>'},
spl:function(){var s=D.spl,top=Math.max.apply(null,s.months.map(function(x){return x.amount}).concat([s.usual,1]));
 var h=head('SPayLater','What you will pay each month');
 s.ask.forEach(function(o){h+='<div class="ask"><div class="between"><div class="l"><b>How did you pay for this?</b><span>'+esc(o.item)+' · delivered '+d(o.date)+'</span></div><b>'+m(o.amount)+'</b></div><div class="g2">'+[[1,'Next month'],[3,'3 months'],[6,'6 months'],[0,'Not SPayLater']].map(function(p){return '<button class="btn" data-a="plan" data-id="'+esc(o.id)+'" data-n="'+p[0]+'">'+p[1]+'</button>'}).join('')+'</div></div>'});
 h+='<section><h2>Coming up</h2><div class="card">'+s.months.map(function(x){return '<button class="row" data-a="spl" data-due="'+x.due+'"><span style="width:52px;font-weight:600">'+d(x.due)+'</span><span style="flex:1;height:14px;border-radius:4px;background:#EEF1F6;overflow:hidden"><i style="display:block;height:14px;border-radius:4px;width:'+(x.amount/top*100)+'%;background:'+(x.paid?'#2E9E5B':'#2F66C4')+'"></i></span><span class="r" style="width:92px;gap:0"><span class="am" style="font-size:15px">'+m(x.amount)+'</span><span class="s">'+(x.paid?'Paid':x.final?'Final':'So far')+'</span></span></button>'}).join('')+'</div>'+(s.usual?'<span class="s">Your usual bill is about '+m(s.usual)+'. Months marked “So far” can still grow.</span>':'')+'<span class="s">Tap a month to copy its amount from Shopee.</span></section>';
 h+='<section><h2>New orders and bills in this forecast</h2><div class="card">'+(s.items.length?s.items.map(function(i){return '<button class="row" data-a="item" data-id="'+esc(i.id)+'"><span class="l"><b style="font-weight:600;overflow-wrap:anywhere">'+esc(i.item)+'</b><span class="s">'+(i.months===1?'Once':i.months+' months')+' from '+dy(i.first)+'</span></span><span class="r"><span class="am" style="font-size:15px">'+m(i.amount)+'</span>'+(i.months>1?'<span class="s">'+m(i.each)+' a month</span>':'')+'</span></button>'}).join(''):'<div class="row s">Nothing yet. New Shopee orders and bills paid with SPayLater show here.</div>')+'</div></section>';return h+'</main>'},
mail:function(){var h=head('Emails',D.lastCheck?'Last checked '+d(D.lastCheck)+', '+t12(D.lastCheck):'Not checked yet')+'<button class="btn p" data-a="check">Check now</button>';
 if(D.review.length)h+='<section><h2 style="color:#7A4300">Needs review</h2>'+D.review.map(function(r){return '<div class="card pad" style="border:2px solid #E7B24C"><div class="between"><div class="l"><b>'+esc(r.subject)+'</b><span class="s">'+d(r.when)+', '+t12(r.when)+'</span></div>'+(r.amount?'<span class="am">'+m(r.amount)+'</span>':'')+'</div><span>'+esc(r.result)+'.</span><div class="btns"><button class="btn p" data-a="rev" data-id="'+esc(r.id)+'">Choose the bill</button><button class="btn" data-a="revno" data-id="'+esc(r.id)+'">Not a bill</button></div></div>'}).join('')+'</section>';
 var li=function(a){return '<div class="card">'+a.map(function(l){return '<div class="row"><span class="l"><b style="font-weight:600;overflow-wrap:anywhere">'+esc(l.result)+'</b><span class="s" style="overflow-wrap:anywhere">'+esc(l.subject)+' · '+d(l.when)+'</span></span>'+(l.amount?'<span class="am" style="font-size:15px">'+m(l.amount)+'</span>':'')+'</div>'}).join('')+'</div>'};
 var u=D.log.filter(function(l){return l.used}),x=D.log.filter(function(l){return !l.used});
 if(u.length)h+='<section><h2 style="color:#14532D">Done automatically</h2>'+li(u)+'</section>';if(x.length)h+='<section><h2>Ignored</h2>'+li(x)+'</section>';
 if(!D.log.length&&!D.review.length)h+='<div class="card empty">No bill emails read yet.</div>';return h+'</main>'},
help:function(){var x=function(t,b){return '<details><summary>'+t+'</summary>'+b+'</details>'},ol=function(a){return '<ol>'+a.map(function(i){return '<li>'+i+'</li>'}).join('')+'</ol>'};
 return head('How to use','Quick guide')+'<section><h2>Every week</h2><div class="card">'+
 x('I paid a bill',ol(['If the biller or bank sends an email, wait for the automatic check. It runs every 30 minutes.','If there is no email, tap the bill, then <b>Mark paid</b>.','Choose how you paid. With SPayLater, the amount is spread over the coming months.']))+
 x('I paid only part of it',ol(['Tap the bill, then pay.','Type the amount you paid.','Choose <b>Keep the rest to pay</b>.','For bills you pay in parts, the balance joins the next bill instead of going overdue.']))+
 x('I made a mistake','<p>Tap <b>Undo</b> right after. Later on, go to <b>Paid</b>, tap the bill, then <b>Not paid yet</b>.</p>')+
 x('There is a yellow box','<p>The app needs one answer from you, usually how you paid for something. One tap is enough.</p>')+'</div></section><section><h2>Every month</h2><div class="card">'+
 x('Update SPayLater',ol(['Open Shopee, then <b>Me &gt; SPayLater &gt; My Bills</b>.','Here, go to <b>SPayLater</b> and tap the month.','Copy the amount. Check <b>This bill is final</b> for the current bill.']))+
 x('Confirm the credit card','<p>After the cut-off, check the statement amount and correct it here if it is different.</p>')+
 x('A bill with no email arrives','<p>Tap it, then <b>Change amount or due date</b>, and type the real amount.</p>')+'</div></section><section><h2>Home screen</h2><div class="card">'+x('Add the bills widget',ol(['Open the Google Calendar app and check the <b>Bills Tracker</b> calendar in its menu.','Long-press an empty part of your home screen, then tap <b>Widgets</b>.','Choose <b>Google Calendar</b>, then <b>Calendar schedule</b>.']))+'</div></section><section><h2>What the labels mean</h2><div class="card">'+
 [['Not Paid','The amount is final'],['Overdue','Past the due date'],['Estimate','The amount can still change'],['Waiting','Showing the last amount for now'],['Balance','Left over, joins the next bill'],['Paid','Done']].map(function(l){return '<div class="row">'+pill({state:l[0],paid:l[0]==='Paid'})+'<span class="s" style="text-align:right">'+l[1]+'</span></div>'}).join('')+'</div></section></main>'},
set:function(){if(!draft)draft={values:{},auto:{},parts:{}};var g=function(k){return k in draft.values?draft.values[k]:D.settings[k]};
 var f=function(k,l){return '<div class="set"><label for="s_'+k.replace(/ /g,'_')+'" style="flex:1;font-weight:500">'+l+'</label><input id="s_'+k.replace(/ /g,'_')+'" inputmode="decimal" data-k="'+k+'" value="'+esc(g(k))+'"></div>'};
 var w=function(on,l,n,at){return '<div class="set"><span class="l"><span style="font-weight:500">'+esc(l)+'</span>'+(n?'<span class="s">'+esc(n)+'</span>':'')+'</span><button class="sw" role="switch" aria-checked="'+on+'" aria-label="'+esc(l)+'" '+at+'><i></i></button></div>'};
 var y=function(k,l,n){return w(g(k)==='Yes',l,n,'data-a="yn" data-k="'+k+'"')};
 return head('Settings','Tap Save when you are done')+'<section><h2>Credit card</h2><div class="card">'+f('Card alert amount','Alert me at (₱)')+f('Card cut-off day','Cut-off day')+f('Card days to due','Days from cut-off to due')+'</div></section><section><h2>SPayLater</h2><div class="card">'+f('SPayLater usual','Usual monthly bill (₱)')+f('SPayLater billing day','Billing day')+f('SPayLater due day','Due day')+'</div></section><section><h2>Email reminders</h2><div class="card">'+f('Remind days before','Days before due date')+y('Remind on due date','On the due date','If still not paid')+y('Remind when overdue','Every day when overdue','Until marked paid')+'</div></section><section><h2>Home screen widget</h2><div class="card">'+y('Show in Google Calendar','Show bills in Google Calendar','For the Google Calendar widget')+y('Show total on today','Show the total on today','Adds one line above your bills')+'<div class="set" style="flex-direction:column;align-items:stretch;padding:12px 14px"><span style="font-weight:500">Next credit card bill so far</span><div class="seg">'+['Today','Due date','Off'].map(function(o){return '<button class="btn '+(g('Card so far in calendar')===o?'on':'')+'" aria-pressed="'+(g('Card so far in calendar')===o)+'" data-a="spot" data-v="'+o+'">'+(o==='Off'?'Hide':o==='Today'?'On today':'On due date')+'</button>'}).join('')+'</div></div>'+'</div></section><section><h2>Mark paid automatically</h2><div class="card">'+
 D.setup.filter(function(b){return b.type!=='One time'}).map(function(b){return b.hasEmail?w(b.bill in draft.auto?draft.auto[b.bill]:b.auto,b.bill,b.type==='Loan'||b.type==='SPayLater'||b.type==='Card'?'From MariBank payment emails':'From payment emails','data-a="auto" data-b="'+esc(b.bill)+'"'):'<div class="set"><span class="l"><span style="font-weight:500">'+esc(b.bill)+'</span><span class="s">No email. Tap Mark paid yourself</span></span></div>'}).join('')+f('Accept short by','Still paid if short by up to (₱)')+'</div></section><section><h2>Bills I pay in parts</h2><div class="card">'+D.setup.filter(function(b){return b.type==="Bill"}).map(function(b){return w(b.bill in draft.parts?draft.parts[b.bill]:b.parts,b.bill,'Balance joins the next bill','data-a="parts" data-b="'+esc(b.bill)+'"')}).join('')+'</div></section><button class="btn p" data-a="save">Save settings</button><section><h2>App status</h2><div class="card"><div class="row"><span>Automatic email check</span><b>'+(D.health.auto?'On, every 30 min':'Off')+'</b></div><div class="row"><span>Inbox</span><b style="overflow-wrap:anywhere;text-align:right">'+esc(D.health.inbox)+'</b></div>'+(D.health.noEmail.length?'<div class="row"><span class="l"><span>No emails seen yet from</span><span class="s">These may be going to another inbox</span></span><b style="text-align:right">'+esc(D.health.noEmail.join(', '))+'</b></div>':'')+'<div class="row"><span>Version</span><b>'+esc(D.health.version)+'</b></div></div></section></main>'}
};
function t12(x){var h=+x.slice(11,13);return (h%12||12)+':'+x.slice(14,16)+(h<12?' AM':' PM')}
function render(){if(!D)return;$('app').innerHTML=V[tab]();
 $('nav').innerHTML=[['bills','Bills'],['card','Card'],['spl','SPayLater'],['mail','Emails']].map(function(n){return '<button data-a="tab" data-t="'+n[0]+'" class="'+(tab===n[0]?'on':'')+'"'+(tab===n[0]?' aria-current="page"':'')+'>'+ic(n[0])+n[1]+'</button>'}).join('')}
var tt;function toast(x,bad,undo){var t=$('toast');t.textContent=x;if(undo){var b=document.createElement('button');b.textContent='Undo';b.dataset.a='undo';t.insertBefore(b,t.firstChild)}t.className=bad?'bad':'';t.style.display='block';clearTimeout(tt);tt=setTimeout(function(){t.style.display='none'},bad||undo?8000:3000)}
function run(fn,args,ok){if(busy)return;busy=true;$('busy').style.display='block';
 var end=function(){busy=false;$('busy').style.display='none'};
 var r=google.script.run.withSuccessHandler(function(v){end();D=v;if(ok!==false&&$('dlg').open)$('dlg').close();render();var t=v.message||ok;if(t)toast(t,false,v.undo)}).withFailureHandler(function(e){end();var x=String(e&&e.message||e).replace(/^(Error|Exception): /,'');if(!D)$('app').innerHTML='<header><h1>Bills</h1></header><main><div class="card pad"><b>The app could not load</b><span>'+esc(x)+'</span><button class="btn p" data-a="reload">Try again</button></div></main>';else if($('dlg').open){var er=$('err');if(er)er.textContent=x;else toast(x,true)}else toast(x,true)});
 r[fn].apply(r,args||[])}
function dlg(h){$('sheet').innerHTML=h.replace('</h3>','</h3><div id="err" class="err" role="alert"></div>');$('sheet').scrollTop=0;if(!$('dlg').open)$('dlg').showModal()}
function one(id){return D.open.concat(D.paid,D.card.bills).filter(function(b){return b.id===id})[0]}
function fld(id,l,v,t){return '<label class="f">'+l+'<input id="'+id+'" '+(t==='date'?'type="date"':t==='text'?'type="text" maxlength="40"':'inputmode="decimal"')+' value="'+esc(v)+'"></label>'}
var CLOSE='<button class="btn" data-a="close">Close</button>';
var A={
tab:function(e){draft=null;tab=e.t;seg='open';render();scrollTo(0,0)},seg:function(e){seg=e.s;render()},close:function(){$('dlg').close()},reload:function(){location.reload()},
open:function(e){var b=one(e.id);if(!b)return;
 if(b.paid)return dlg('<h3>'+esc(b.bill)+'</h3><div class="between"><span class="big">'+m(b.amount)+'</span>'+pill(b)+'</div><span class="s">'+esc(when(b))+(b.paidWith?' · '+esc(b.paidWith):'')+'</span><button class="btn d" data-a="unpay" data-id="'+esc(b.id)+'">Not paid yet</button>'+CLOSE);
 dlg('<h3>'+esc(b.bill)+'</h3><div class="between"><span class="big">'+m(b.amount)+'</span>'+pill(b)+'</div><span class="s">'+esc(when(b))+'</span><button class="btn p" data-a="payform" data-id="'+esc(b.id)+'">'+(b.parts?'Pay or pay part':'Mark paid')+'</button>'+(b.state==='Balance'?'<button class="btn" data-a="chargeform" data-id="'+esc(b.id)+'">New bill arrived</button>':'')+'<button class="btn" data-a="editform" data-id="'+esc(b.id)+'">Change amount or due date</button><button class="btn d" data-a="delform" data-id="'+esc(b.id)+'">Remove this bill</button>'+CLOSE)},
payform:function(e){var b=one(e.id),o=b.type==='Bill'||b.type==='One time'?[['SPayLater, 3 months','SPayLater',3],['SPayLater, next month','SPayLater',1],['Credit card','Credit card',0],['MariBank','MariBank',0],['Cash or other','Other',0]]:[['MariBank','MariBank',0],['Other','Other',0]];
 dlg('<h3>Mark '+esc(b.bill)+' paid</h3>'+fld('pa','Amount paid (₱)',b.amount.toFixed(2))+fld('pd','Date paid',D.today,'date')+'<div class="f" style="font-size:14px;font-weight:600">Paid with</div><div class="g2">'+o.map(function(x,i){return '<button class="pick" aria-pressed="'+(o.length===2&&i===0)+'" data-a="pick" data-how="'+x[1]+'" data-n="'+x[2]+'">'+x[0]+'</button>'}).join('')+'</div><button class="btn p" data-a="pay" data-id="'+esc(b.id)+'">Mark paid</button>'+CLOSE)},
pick:function(e,el){[].forEach.call(document.querySelectorAll('.pick'),function(p){p.setAttribute('aria-pressed',p===el)})},
pay:function(e){var p=document.querySelector('.pick[aria-pressed=true]');if(!p){$('err').textContent='Choose how you paid.';return}var b=one(e.id),a=parseFloat($('pa').value.replace(/[^0-9.]/g,''))||0;pend={amount:$('pa').value,date:$('pd').value,how:p.dataset.how,months:+p.dataset.n};
 if(a>0&&a<b.amount-D.settings['Accept short by'])return dlg('<h3>Is '+esc(b.bill)+' fully paid?</h3><span>You paid '+m(a)+'. The bill is '+m(b.amount)+'.'+(b.parts?' The balance joins your next bill, so it will not show as overdue.':'')+'</span><button class="btn p" data-a="part" data-id="'+esc(b.id)+'">Keep the rest to pay ('+m(b.amount-a)+')</button><button class="btn" data-a="full" data-id="'+esc(b.id)+'">Yes, fully paid</button>'+CLOSE);
 run('apiPay',[e.id,pend],'Marked paid')},
part:function(e){pend.part=true;run('apiPay',[e.id,pend],'Saved')},full:function(e){run('apiPay',[e.id,pend],'Marked paid')},undo:function(){run('apiUndo',[],'Undone')},
with:function(e){run('apiPaidWith',[e.id,e.how,+e.n],'Saved')},unpay:function(e){run('apiUnpay',[e.id],'Moved back to To pay')},
editform:function(e){var b=one(e.id);dlg('<h3>Change '+esc(b.bill)+'</h3>'+fld('ea','Amount (₱)',b.amount.toFixed(2))+fld('ed','Due date',b.due,'date')+'<button class="btn p" data-a="edit" data-id="'+esc(b.id)+'">Save</button>'+CLOSE)},
chargeform:function(e){var b=one(e.id);dlg('<h3>New '+esc(b.bill)+' bill</h3><span>Your balance of '+m(b.amount)+' will be added to it.</span>'+fld('na','New bill only, without the old balance (₱)','')+fld('nd','Due date',b.due,'date')+'<button class="btn p" data-a="charge" data-id="'+esc(b.id)+'">Add new bill</button>'+CLOSE)},
charge:function(e){run('apiNewCharge',[e.id,$('na').value,$('nd').value],'New bill added')},
edit:function(e){run('apiEdit',[e.id,$('ea').value,$('ed').value],'Saved')},
delform:function(e){var b=one(e.id);dlg('<h3>Remove '+esc(b.bill)+' due '+dy(b.due)+'?</h3><span>This deletes this one bill of '+m(b.amount)+' from your Sheet.</span><button class="btn d" data-a="del" data-id="'+esc(b.id)+'">Remove bill</button>'+CLOSE)},
del:function(e){run('apiDelete',[e.id],'Bill removed')},
addbill:function(){seg='open';dlg('<h3>Add a bill</h3>'+fld('bn','Name','','text')+fld('ba','Amount (₱)','')+fld('bd','Due date',D.today,'date')+'<label style="display:flex;gap:10px;align-items:center;min-height:44px;font-weight:600"><input id="bm" type="checkbox" style="width:22px;height:22px">Repeats every month</label><button class="btn p" data-a="savebill">Add bill</button>'+CLOSE)},
savebill:function(){run('apiAddBill',[{name:$('bn').value,amount:$('ba').value,due:$('bd').value,monthly:$('bm').checked}],'Bill added')},
addbuy:function(){dlg('<h3>Add a card purchase</h3>'+fld('cn','Store','','text')+fld('ca','Amount (₱)','')+fld('cd','Date',D.today,'date')+'<button class="btn p" data-a="savebuy">Add purchase</button>'+CLOSE)},
savebuy:function(){run('apiAddBuy',[{name:$('cn').value,amount:$('ca').value,date:$('cd').value}],'Purchase added')},
buy:function(e){var b=D.card.buys.filter(function(x){return x.id===e.id})[0];dlg('<h3>'+esc(b.merchant)+'</h3><span class="big">'+m(b.amount)+'</span><span class="s">'+dy(b.date)+'</span><button class="btn d" data-a="dropbuy" data-id="'+esc(b.id)+'">Remove, this was refunded or wrong</button>'+CLOSE)},
dropbuy:function(e){run('apiDropBuy',[e.id],'Purchase removed')},
plan:function(e){run('apiPlan',[e.id,+e.n],+e.n?'Added to your SPayLater forecast':'Not counted in SPayLater')},
item:function(e){var i=D.spl.items.filter(function(x){return x.id===e.id})[0];dlg('<h3>'+esc(i.item)+'</h3><span class="big">'+m(i.amount)+'</span><span class="s">'+(i.months===1?'Once':i.months+' months')+', starting '+dy(i.first)+'</span><button class="btn" data-a="unplan" data-id="'+esc(i.id)+'">Change payment plan</button>'+CLOSE)},
unplan:function(e){run('apiUnplan',[e.id],'Choose the plan again')},
spl:function(e){var x=D.spl.months.filter(function(y){return y.due===e.due})[0];if(x.paid)return toast('This month is already paid');dlg('<h3>SPayLater due '+dy(x.due)+'</h3><span>Copy the amount shown in Shopee under My Bills.</span>'+fld('sa','Amount in Shopee (₱)',x.amount.toFixed(2))+'<label style="display:flex;gap:10px;align-items:center;min-height:44px;font-weight:600"><input id="sf" type="checkbox" style="width:22px;height:22px" '+(x.final?'checked':'')+'>This bill is final</label><button class="btn p" data-a="savespl" data-due="'+x.due+'">Save</button>'+CLOSE)},
savespl:function(e){run('apiSpl',[e.due,$('sa').value,$('sf').checked],'SPayLater updated')},
check:function(){run('apiCheck',[])},
rev:function(e){var r=D.review.filter(function(x){return x.id===e.id})[0];dlg('<h3>Which bill did you pay?</h3><span>'+(r.amount?m(r.amount)+' on ':'')+d(r.when)+'</span>'+(D.open.length?D.open.map(function(b){return '<button class="btn between" data-a="revyes" data-id="'+esc(r.id)+'" data-b="'+esc(b.id)+'"><span>'+esc(b.bill)+' · '+d(b.due)+'</span><span>'+m(b.amount)+'</span></button>'}).join(''):'<span>No bills are open.</span>')+CLOSE)},
revyes:function(e){run('apiReview',[e.id,e.b],'Marked paid')},revno:function(e){run('apiReview',[e.id,''],'Ignored')},
yn:function(e,el){var on=el.getAttribute('aria-checked')!=='true';el.setAttribute('aria-checked',on);draft.values[e.k]=on?'Yes':'No'},
auto:function(e,el){var on=el.getAttribute('aria-checked')!=='true';el.setAttribute('aria-checked',on);draft.auto[e.b]=on},
spot:function(e,el){draft.values['Card so far in calendar']=e.v;[].forEach.call(el.parentNode.children,function(b){b.classList.toggle('on',b===el);b.setAttribute('aria-pressed',b===el)})},
parts:function(e,el){var on=el.getAttribute('aria-checked')!=='true';el.setAttribute('aria-checked',on);draft.parts[e.b]=on},
save:function(){if(Object.keys(draft.parts).length)draft.values['Bills paid in parts']=D.setup.filter(function(b){return b.type==='Bill'&&(b.bill in draft.parts?draft.parts[b.bill]:b.parts)}).map(function(b){return b.bill}).join(', ');[].forEach.call(document.querySelectorAll('[data-k]'),function(i){if(i.tagName==='INPUT')draft.values[i.dataset.k]=i.value});var p=draft;run('apiSettings',[p],'Settings saved')}
};
document.addEventListener('click',function(ev){if(ev.target===$('dlg'))return $('dlg').close();var el=ev.target.closest('[data-a]');if(el&&!busy)A[el.dataset.a](el.dataset,el)});
document.addEventListener('visibilitychange',function(){if(!document.hidden&&D&&!busy&&!$('dlg').open&&tab!=='set')run('apiLoad',[],false)});
run('apiLoad');
})();
</script></body></html>`;
