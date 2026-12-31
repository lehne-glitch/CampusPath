/**
 * CampusPath feature requests: adds what a student sends to the "Requests" tab of this sheet.
 * Setup steps are in README.md. The web app only ever writes; nothing in the sheet can be read through it.
 * The next line limits this script to the one sheet it's pasted into.
 * @OnlyCurrentDoc
 */
const TAB = 'Requests', HEADER = ['Received', 'Page', 'Request', 'Status'];
const MAX_TEXT = 1000, MAX_PAGE = 40, MAX_PER_DAY = 200;

function doPost(e) {
  try {
    return reply_(receive_(JSON.parse(e.postData.contents)));
  } catch (err) {
    console.error(err);   // shows under Executions in Apps Script
    return reply_({ ok: false, error: 'not saved' });
  }
}

// no "ok" here, so the site can never mistake this page for a saved request
function doGet() {
  return reply_({ status: 'running' });
}

function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function receive_(data) {
  if (data.website) return { ok: true };   // the hidden box: only bots fill it in, and they aren't told
  const text = typeof data.text === 'string' ? data.text.trim() : '';
  const page = typeof data.page === 'string' ? data.page.trim().slice(0, MAX_PAGE) : '';
  if (!text) return { ok: false, error: 'empty' };
  if (text.length > MAX_TEXT) return { ok: false, error: 'too long' };

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, error: 'busy' };
  try {
    return store_(page, text);
  } finally {
    lock.releaseLock();
  }
}

function store_(page, text) {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = book.getSheetByName(TAB) || book.insertSheet(TAB);
  if (!sheet.getLastRow()) sheet.appendRow(HEADER);
  const last = sheet.getLastRow(), now = new Date();
  if (last > 1) {
    const today = sheet.getRange(2, 1, last - 1, 1).getValues().filter(([d]) => new Date(d).toDateString() === now.toDateString());
    if (today.length >= MAX_PER_DAY) return { ok: false, error: 'full for today' };
  }
  if (last >= sheet.getMaxRows()) sheet.insertRowAfter(last);
  const row = sheet.getRange(last + 1, 1, 1, HEADER.length);
  row.setNumberFormats([['yyyy-mm-dd hh:mm', '@', '@', '@']]);   // '@' is plain text; it must come before the values
  row.setValues([[now, plain_(page), plain_(text), 'new']]);
  SpreadsheetApp.flush();
  return { ok: true };
}

// A leading apostrophe makes Sheets treat the cell as text, so a stranger's "=IMPORTXML(...)" never runs.
function plain_(s) {
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}
