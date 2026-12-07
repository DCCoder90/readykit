# Groups

A group adds up separate items in one unit. "How much drinking water do we have?" is spread across
water jugs, bottled water and a rain barrel in different places; a group called "Drinking water"
answers it in one number, for example "84 L", with an optional target and days of supply.

## Create a group

1. Open **Groups** (in the Plan section, or under **More** on a phone) and choose **New group**.
2. Enter a **Name** and, optionally, a **Description**.
3. Under **Show totals in**, choose the unit for the total, for example `gal` or `L`.
4. Optionally set a **Target** and a **Daily need**, both in that unit.
5. Under **Members**, choose how items join the group:
   - **Chosen by hand**: you add each item yourself.
   - **Every item matching a rule**: items join automatically (see [Rule groups](#rule-groups)).
6. Tick **Pin to the dashboard** to show the group on the dashboard.
7. Save.

## Manual groups

For a group **Chosen by hand**, open the group, pick an item under **Add to group**, and add it.
**Remove** takes an item out again.

## Rule groups

A rule group stays up to date by itself: every item that matches the rule is a member, including
items you add later.

A rule is a list of conditions. Each condition is one of:

- **Tag is** / **Tag is not**
- **Category is** / **Category is not**
- **Name contains** / **Name does not contain**

Then choose whether **Items must meet** **All conditions** or **Any condition**. Use **Add condition**
for more (up to 20).

Examples:

- "Drinking water": **Tag is** "drinking water", **All conditions**.
- "Batteries, not rechargeable": **Category is** "Batteries" and **Name does not contain**
  "rechargeable", **All conditions**.
- "Cooking fuel": **Name contains** "propane" or **Name contains** "butane", **Any condition**.

Rules that matter:

- Kits themselves are never members of a rule group; their contents can be.
- Items in a rule group cannot also be added by hand.
- An item with no category meets "Category is not …".
- If a tag or category used in a condition is moved to the trash, it counts as absent until restored:
  a "Tag is" condition on it is never met, and a "Tag is not" condition always is. The group form shows such a condition as removed and
  asks you to choose another.

## Totals, targets and days of supply

The group page shows:

- **Total**: the members' amounts added up and converted to the group's unit, then shown in your own
  units (someone using metric sees a gallon group in litres).
- **Progress towards the target**, as a percentage of the **Target**. It can go past 100%.
- **Days of supply**: the total divided by the **Daily need**, rounded down.
- **Members**, with each one's amount.

A member's amount is its quantity times its **Size of one**, or simply its quantity when the counting
unit is already a measure (for example `gal`). Batched items count all their batches; expired stock
still counts here (the expiry lists warn you about it separately).

### Not counted

Members whose amount cannot be added are listed under **Not counted** with the reason, never quietly
added:

- **no size set**: the item is counted in pieces and has no size (set **Size of one** and **Size
  unit** on the item).
- **measured differently**: the item is measured in another dimension, for example kilograms in a
  litres group.
- **retired or in the trash**: for hand-picked members; you can **Remove** them.

Each group stands alone: groups do not contain other groups, so "drinking", "cooking" and "cleaning"
water stay separate.

## Readiness on the dashboard

Pinned groups appear on the dashboard under **Pinned groups**. The **Readiness** chart shows each
group that has a target as a bar of its progress. Groups without a target are counted underneath
("N more groups have no target").
