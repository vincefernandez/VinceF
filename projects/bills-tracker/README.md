# Bills Tracker & Email Checker

A private phone app that shows what is left to pay and when. A Google Apps Script reads bill and payment emails, marks bills paid in a Google Sheet, and puts due dates in a calendar for a home screen widget.

**Case study, video and tutorial:** https://vincefernandez.github.io/VinceF/projects/bills-tracker/

> All bills, amounts and screenshots here are sample data. No real accounts, emails or sheet IDs are included.

| Bills | Paying | Credit card | Installments |
| --- | --- | --- | --- |
| ![Bills](images/home.jpg) | ![Paying a bill](images/pay.jpg) | ![Credit card](images/card.jpg) | ![Installments](images/spl.jpg) |

## What it does

- Checks Gmail every 30 minutes for messages from a short list of billers.
- Adds new bills and marks bills paid. If a match is not clear, it asks.
- Counts a payment once, even when the bank and the biller both send an email.
- Moves the balance of a part payment to the next bill instead of marking it overdue.
- Builds up the next credit card bill from purchase alerts, using your cut-off date.
- Spreads installments over the coming months.
- Sends a morning reminder email and shows unpaid bills in Google Calendar.

## Set it up

You need a Google account and about 10 minutes on a computer.

1. Go to [script.google.com](https://script.google.com) and create a new project.
2. Replace the sample code with [`apps-script/Code.gs`](apps-script/Code.gs) and save.
3. Choose `setup` in the function list and click **Run**.
4. Approve access. Google says the app is not verified because it is your own script.
5. Check the log. It says `SETUP FINISHED` and shows the link to your new Google Sheet.
6. Choose **Deploy > New deployment > Web app**. Set **Execute as: Me** and **Who has access: Only myself**.
7. Open the link ending in `/exec` on your phone and choose **Add to Home screen**.
8. For the widget, show the **Bills Tracker** calendar in the Google Calendar app, then add its **Calendar schedule** widget.

To use a sheet you already have, paste its ID in `SHEET_ID` before running `setup`.

**After changing the code:** save, then **Deploy > Manage deployments > Edit > New version**. The link stays the same.

## Add your bills

Edit the `Bill Setup` tab, or tap **+** in the app.

| Column | Example | Notes |
| --- | --- | --- |
| Bill | `Internet` | Any name |
| Type | `Bill` | `Bill`, `Card`, `SPayLater` or `Loan` |
| Due day | `5` | Day of the month |
| Fixed amount | `1500` | For loans |
| Last due | `2027-06-03` | For loans, the final payment date |
| Auto mark paid | `Yes` | `No` sends matches to review |
| Match words | `pldt` | Words that identify the biller in an email |

## Supported emails

MariBank, PLDT, Meralco and Shopee (Philippines). To add another, put its domain in `SENDERS` and add its format to `parseEmail_`. Email formats can change, so check the **Emails** screen if something stops matching. The Meralco payment format has not been confirmed with a real email yet.

## Privacy

- The app runs in your own Google account and has no other server.
- Google asks for full Gmail access because the simple Gmail service has no smaller option. The code only searches the listed senders, and only sends reminders to you.
- Security codes and marketing emails are skipped.
- Never deploy it with access set to **Anyone**. Anyone with the link could change your bills.

## Tests

The rules run against small stand-ins for Google's services, so no account is needed.

```bash
node tests/run.js
```

## Troubleshooting

| Problem | Fix |
| --- | --- |
| "Sorry, unable to open the file" | The browser is using another Google account. Use a browser signed in only to the account that owns the script. |
| A bill did not turn Paid | Tap **Emails > Check now**, look for the message in Gmail and Spam, or mark it paid by hand. |
| "different column names" | A column title was changed in the sheet. Restore the name shown in the message. |
| Nothing in the widget | Check the **Bills Tracker** calendar in the Google Calendar app menu. |
