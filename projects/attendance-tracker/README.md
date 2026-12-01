# Walk-In Board: Attendance & Walk-In Tracker

A Google Sheets tracker my supervisor asked me to build. It shows who is handling walk-in clients at the office right now, who is in, and who is on leave. The team uses it every day.

**Case study and video:** https://vincefernandez.github.io/VinceF/projects/attendance-tracker/

> Staff names, photos and leave details are private and are not included in this repository. The video uses made-up names.

## Tabs

| Tab | What it's for |
| --- | --- |
| `Walk-In Board` | The dashboard: live tiles, today's lineup with photos and status, and the monthly walk-in roster |
| `Employee Log` | Where entries are added: name, type (Walk In AM, Walk In PM, On Leave / Absent, Half day), start date and end date |
| `Employee Details` | Staff list: photo, name, role, shift, Active? and the profile image link |
| `Holidays` | Public holidays, shown on the roster and on everyone's status |

## How it works

1. **Log it.** Pick a name and type from the dropdowns and enter the dates. The name list comes straight from Employee Details, so new staff appear automatically.
2. **Instant checks.** A `Check` column flags an overbooked walk-in shift, an end date before the start date, or a name that isn't in Employee Details.
3. **Live board.** The "on walk-in right now" tile shows the AM person until the PM start time (a setting on the board), then the PM person. The sheet recalculates every minute.
4. **Monthly roster.** A 6-week calendar for any month (type a date in the month box). Open weekday slots are red, double bookings orange, holidays blue, and today is highlighted.

## Key formulas

- **Status per person:** `LET` with a small `LAMBDA` that counts matching log entries for today, and `IFS` to pick the status in priority order (Holiday, On leave, Walk-in all day, Walk-in AM, Walk-in PM, Half day, In office).
- **Roster slots:** `FILTER` the log for the shift type and date, then `TEXTJOIN` the first names, so two people on one shift both show up.
- **Photos:** `XLOOKUP` the image link and show it with `IMAGE`; staff without a photo get an initials badge.
- **Active staff list:** `FILTER` Employee Details where `Active?` is Yes.

## What the redesign fixed

- The calendar only had 5 weeks, so some months lost their last days. It now has 6.
- Afternoon walk-ins disappeared after the first week (the formula took the 2nd match instead of the 1st). Slots now list everyone booked.
- "Live Staff Availability" used the selected month instead of today, and only listed people with log entries. The new lineup shows every active staff member with today's status.
- Holidays were logged as a fake staff member, and the Holidays tab wasn't used. Holidays now come from their own tab.
- Photo formulas in Employee Details pointed at the wrong rows.
- The overbooking check only existed on 2 rows; it now covers the whole log.
