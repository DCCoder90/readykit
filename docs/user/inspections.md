# Inspections

Some things need looking at on a schedule: press the test button on a smoke alarm, charge a power
bank, check the pressure gauge on an extinguisher, look over a go bag. readykit keeps those
schedules, works out the due dates, and reminds you.

## Inspection points

An **inspection point** is one recurring check on one item. An item can have several, each with its
own schedule: "Charge" every 3 months and "Replace battery" every year, for example.

### Add an inspection point

1. Open the item.
2. Under **Inspections**, open **Add inspection point**.
3. Fill in:
   - **Name**, for example "Test alarm".
   - **Checklist** (optional): the steps, one per line. Lines that start with `-` become tick boxes
     when you inspect. They guide you and are not saved.
   - **Every** and the **Interval unit**: **Days**, **Months** or **Years**, or **No repeat** for a
     one-off check.
   - **Due no later than the earliest expiry**: tick this to make the check due by the time the
     item's first batch expires, even if the interval would make it later.
4. Choose **Add inspection point**.

To change or remove a point, open it (click its name) and use **Edit inspection point** or **Delete
inspection point**.

### How due dates work

- A new point is due **right away**: until it has been inspected once, its due date is the day the
  item was created. This catch-up makes sure every check is done at least once.
- After that, the next due date is the last inspection date plus the interval.
- A point with **No repeat** is due once and then never again (unless it is capped at the earliest
  expiry).
- The item's due date is the earliest of its points.
- "Due soon" uses the collection's **Due-soon window (days)**, set by the owner in **Collection
  settings** (14 days unless changed). The same window decides what counts as "expiring soon".

The **Inspections** page (in the Plan section) has two tabs. **Scheduled** lists every scheduled
point, soonest first, and the items **Waiting for a first test**. **Past** lists every recorded
inspection in the collection, newest first, with its date, item, point, result and who did it;
choose one to open it (see [Inspection history](#inspection-history)).

## Inspect an item

Every item has an **Inspect** button, whether or not it has a schedule. Use it whenever you check
something: on schedule, early, or just because you happened to look.

![Inspecting an item](../images/desktop-inspect-light.png)

1. Open the item and choose **Inspect**. (Or choose **Inspect** next to a specific point.)
2. Under **Which check?**, pick one of the item's inspection points, or **General check (no
   schedule)**.
3. Work through the **Checklist**, if the point has one.
4. Choose the **Result**: **OK**, **Needs attention** or **Failed**.
5. Check the **Date**. It defaults to today. You can back-date an inspection, but not set one in the
   future.
6. Optionally enter a **Recount** (see below) and **Notes**.
7. Choose **Save inspection**.

The **Inspection saved** screen shows the new next due date. You can add photos there right away
(for example of a gauge reading) under **Photos and files**, with **Take photo** if you want to use
the camera. Choose **Done** when finished.

### Rules that matter

- **Early counts as done.** Inspecting a scheduled point before it is due records it as done, and
  the next due date is counted from that day.
- **A general check** has no schedule and is never due. readykit creates a point named "General
  check" the first time you use it and records later general checks on the same point.
- **The result does not move the schedule.** Any result counts as an inspection. A **Needs
  attention** or **Failed** result is recorded in the history, but it is up to you to follow up: fix
  the item, flag it for restock, or retire it.
- **An OK result clears "Needs first test".** Tick **Needs first test** on an item you have not
  tried yet (a new stove, a new radio); it shows on the dashboard until an inspection with the result
  **OK**.
- **Back-dating** never moves the "last done" date backwards.

### Recount

An inspection is a good moment to count what is there.

- On a **simple** item, the **Recount** becomes the item's new quantity, and the change is recorded
  in its history.
- On a **batched** item, the count is recorded with the inspection, but batch quantities are not
  changed, because readykit cannot know which batches the difference belongs to. Adjust the batches
  on the item page.

## Inspection history

Open an inspection point to see its **Inspection history**: each inspection with its date, who did
it, the result, any recount ("Counted …") and notes. Inspections also appear in the item's
**History** and on the **Past** tab of the **Inspections** page.

Choose an inspection in any of these places (on a point, its result and date) to open it on its own
page: the item and point, the date, the result, who did it, the recount if one was made, the notes in
full, the point's next due date, and its photos and files. You can add more photos there. An
inspection whose item is in the trash still opens, with a note saying so.

Due and overdue checks show up on the dashboard, on the kit they belong to (as **Due
inspections**), in your [calendar feed and reminder digests](reminders.md), and in the items list
filters **Overdue** and **Due soon**.
