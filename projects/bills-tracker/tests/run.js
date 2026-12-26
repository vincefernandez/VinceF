// Runs the real Code.gs against small stand-ins for Google's services. No Google account needed.
//   node tests/run.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');

const checks = `
let failed = 0;
const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) failed++; console.log((ok ? 'ok    ' : 'FAIL  ') + name + (ok ? '' : '  got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want))); };
const BANK = 'Alerts <alerts@maribank.com.ph>', SHOP = 'Shopee <info@mail.shopee.ph>', POWER = 'Meralco <customercare@meralco.com.ph>', NET = 'PLDT <sa-payex@pldt.com.ph>';
const bill = (n) => view_().open.filter((b) => b.bill === n).map((b) => [b.amount, b.due, b.state]);
const events = () => Object.values(Object.values(CALS)[0].ev).map((e) => e.d + ' ' + e.t).sort();

// first run: creates the sheet, example bills, settings and timers by itself
setup();
eq('first run adds example bills', read_('Bill Setup').length, 5);
eq('two timers', TRIG.length, 2);
setup();
eq('setup is safe to repeat', [TRIG.length, read_('Bill Setup').length], [2, 5]);

// dates and money
const s = settings_();
eq('card cut-off day', cardDue_('2027-01-15', s), '2027-02-04');
eq('day after cut-off goes to the next bill', cardDue_('2027-01-16', s), '2027-03-07');
eq('SPayLater before billing day', splFirstDue_('2027-01-24', s), '2027-02-05');
eq('SPayLater from billing day', splFirstDue_('2027-01-25', s), '2027-03-05');
eq('leftover centavo goes to the last part', parts_(100, 3), [33.33, 33.33, 33.34]);

// a new bill by email
mail('a', '2027-01-01T08:00:00', POWER, 'Your bill', 'Current Amount Due: PHP 2,450.00 Due Date: 02 January 2027 To access');
mail('b', '2027-01-01T08:01:00', 'x <alerts@maribank.com.ph.fake.com>', 'MariCard Credit Bill Full Repayment', 'amounting to PHP 1.00');
mail('c', '2027-01-01T08:02:00', SHOP, 'Use OTP to verify', '123456');
apiCheck();
eq('new bill read from email', bill('Electricity'), [[2450, '2027-01-02', 'Not Paid']]);
eq('look-alike senders and codes are never read', read_('Email Log').map((l) => l['Message ID']), ['a']);

// part payment: the balance joins the next bill
mail('d', '2027-01-01T08:30:00', BANK, 'Successful Bills Payment', 'processed successfully Paid to:MERALCO Payment amount: ₱ 1,000.00 Payment fee');
apiCheck();
eq('part payment moves the balance', bill('Electricity'), [[1450, '2027-02-02', 'Balance']]);
mail('e', '2027-01-01T08:40:00', POWER, 'Payment received', 'We received your payment of PHP 1,000.00');
apiCheck();
eq('bank and biller emails count once', bill('Electricity'), [[1450, '2027-02-02', 'Balance']]);
NOW = '2027-01-26T01:00:00Z';
mail('f', '2027-01-25T08:00:00', POWER, 'Your bill', 'Current Amount Due: PHP 2,000.00 Due Date: 02 February 2027 To access');
apiCheck();
eq('new bill adds the old balance', bill('Electricity'), [[3450, '2027-02-02', 'Not Paid']]);

// card purchases, SPayLater and undo
mail('g', '2027-01-25T09:00:00', BANK, 'Successful Credit Card Transaction', 'Transaction Amount: PHP 540.00 Merchant: SAMPLE STORE Please save this email');
let v = apiCheck();
eq('card purchase added', [v.card.spent, v.card.due], [540, '2027-03-07']);
const id = v.open.find((b) => b.bill === 'Electricity').id;
v = apiPay(id, { amount: '3450', date: '2027-01-26', how: 'SPayLater', months: 3 });
eq('paid with SPayLater spreads the cost', v.spl.months.slice(1, 4).map((m) => m.amount), [1150, 1150, 1150]);
v = apiUndo();
eq('undo restores everything', [bill('Electricity')[0][0], v.spl.months[1].amount], [3450, 0]);

// calendar
eq('bills appear on their due date', events().includes('2027-02-02 Electricity ₱3,450.00'), true);
CALFAIL = true;
eq('a calendar problem never stops the app', apiLoad().open.length > 0, true);
console.log(failed ? failed + ' FAILED' : 'ALL PASSED');
if (failed) process.exitCode = 1;
`;
vm.runInNewContext([read('fakes.js'), read('../apps-script/Code.gs'), checks].join('\n'), { console, process });
