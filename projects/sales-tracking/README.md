# Sales Tracking & Operations Automation

A back-office system for a two-branch food franchise (Waffle Time), built entirely on Google Workspace. It replaced paper sales tallies with phone-friendly Google Forms and an automated Google Sheets workbook that handles daily closing, cash turnover, bank deposits, attendance and payroll.

**Case study and video:** https://vincefernandez.github.io/VinceF/projects/sales-tracking/

> Business data, staff details, rates and account information are private and are not included in this repository.

## Stack

- **Google Forms** — staff data entry (daily closing, attendance)
- **Google Sheets** — workbook with formulas, summaries and dashboard
- **Google Apps Script** — automation and scheduled triggers
- **Gmail** — reading e-wallet (QR Ph) settlement emails
- **Google Drive** — receipt and attendance photo storage

## How it works

1. **Staff submit** a daily closing form per branch (gross sales, cash counted, QR sales, expenses with optional receipt photo) and an attendance form (branch, duty type, photo).
2. **Sheets organizes** responses into one closing record per branch per business day.
3. **Apps Script automates** the summaries, the QR settlement cross-check, photo filing and payslips.
4. **Owners review** a dashboard filterable by week or month, plus cash on hand, deposits and payroll.

## Workbook tabs

| Tab | Purpose |
| --- | --- |
| `Closing` | Daily closing form responses |
| `Attendance` | Time-in from form timestamp, duty type (opening / closing), photo |
| `Daily` | One row per day, each branch in its own columns (new branch = new columns) |
| `Dashboard` | Totals and trends filtered by week or month |
| `Cash`, `Cash_Turnover` | Cash handed over by staff and cash held by the owners |
| `Deposit_Slip` | Bank deposits with the sales date range covered per branch, and remaining balance |
| `Turnover_Short` | Differences between cash staff report and cash the owner counts |
| `Owner_Expenses` | Expenses paid from owner-held cash |
| `QRPH_Maya` | QR payment settlements for both branches, read from the providers' emails |
| `Daily_Report` | Print-ready daily report, one row per branch per day |
| `Payroll`, `Payslip` | Pay per cutoff (hourly rate × duty hours, late deductions, government contributions) and payslip |
| `Setup`, `Guide` | Branches, staff, rate levels, and a user guide |

## Automations (Apps Script)

| Script | What it does |
| --- | --- |
| `UpdateAll` | Refreshes the daily summary and dashboard from the latest responses |
| `MayaQRPH` | Time-driven trigger (daily, 2 PM) that reads settlement emails in Gmail and logs the settled amount for cross-checking |
| Payslip | Generates each employee's payslip per cutoff and emails it from the business account |
| Attendance photos | Files attendance photos into per-branch Drive folders on a separate storage account |

## Owner app: Fergam

[Fergam](https://fergam.vercel.app) is a private, phone-friendly web app for the owner (login required). It reads the same Google Sheet, which stays the single source of truth.

- **Home:** cash on hand, next deposit, cash still at the branches, and a "needs checking" list
- **Add:** record cash turnover, bank deposits and owner expenses
- **Report / Sales / Payroll / QRPH:** printable daily report, sales by branch, payroll per cutoff with one-click payslip sending, QR settlements
- **Login:** email and password, then a 6-digit PIN sent by email
- **Stack:** plain HTML/JS front end, Vercel Functions, and an Apps Script web app as the data API

## Design decisions

- Sales and expenses share one closing form because staff do both together at shift end.
- One closing record per branch per business date.
- Corrections are filed with a reason; the original record is always kept.
- Shortages and overages are recorded separately, with the staff on duty — never netted.
- Historical paper-era data was intentionally not imported.

## Source code

The Apps Script source lives in the workbook's bound script project. To publish it here, use [clasp](https://github.com/google/clasp):

```bash
npm i -g @google/clasp
clasp login
clasp clone <SCRIPT_ID> --rootDir projects/sales-tracking/apps-script
```

Before committing, remove any email addresses, spreadsheet/folder IDs, names and pay rates.
