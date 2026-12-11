# Locations

Locations answer "where is it?". They nest as deep as you like: a site, a room, a shelf, a bin on
that shelf. Every item sits in a location, inside a [kit](kits.md), or is "not placed yet" (for
example while it is on order).

## Add a location

1. Open **Locations** and choose **Add location**.
2. Enter a **Name**, for example "Basement shelf".
3. Pick a **Kind**: **Area**, **Room** or **Container**. The kind is only a label to help you; it
   does not change how the location behaves.
4. Under **Inside**, choose the location it belongs in, or **Nothing (top level)**.
5. Optionally add a **Description**, then save.

To add a location inside an existing one, open that location and choose **Add a location inside
this one**.

## The location page

A location page shows:

- **Inside this location**: the locations nested in it.
- **Items here**: what is stored directly in it. **Add item here** creates an item already placed
  here.
- **Totals here**: everything in this location and the ones inside it, kit contents included,
  added up by unit (for example litres of water, number of batteries). Retired items and kits
  themselves are not counted.
- **Photos and files**: pictures of the shelf, a floor plan, and so on. **Take photo** uses the
  camera without leaving readykit (see [Photos and files](items.md#photos-and-files)).
- The location's QR label (see [QR labels](#qr-labels)).

## Move things around

- **Move a location** (with everything in it): open it, choose **Edit**, and change **Inside**. A
  location cannot be placed inside itself or inside one of its own sub-locations.
- **Move one item**: edit the item and change **Where is it?** (see [Items](items.md)).
- **Move many items at once**: on the **Items** list, tick the items and use **Move to** (see
  [Kits](kits.md#move-many-items-at-once)).

## Delete a location

**Delete location** only works on an empty location. If it still holds items or other locations,
readykit says "Move or delete what's in this location first." Nothing is ever re-homed silently.

A deleted location goes to the **Trash**, where you can restore it.

## QR labels

Stick a QR label on a shelf, bin or box. Scanning it with a phone opens that location in readykit,
so you can see at once what should be inside.

### Print a sheet of labels

1. Open **QR labels** (in the Organize section, or under **More** on a phone).
2. Under **Locations**, tick the locations you want labels for.
3. Choose the **Paper**: **Letter** or **A4**.
4. Choose **Make PDF**, then print the PDF.

Each sheet has 10 labels (2 across, 5 down) with dashed cut lines. Each label shows the QR code, the
location's name and its path.

To print the label for a single location, open the location and choose **Print QR label**.

### Rules that matter

- A label opens the location only for **members of the collection**. For anyone else it leads
  nowhere, so a label on a box does not reveal what is inside.
- A label keeps working when you rename or move the location.
- Labels print with standard PDF fonts, which cover Latin letters only. Other characters print as
  `?`.
- You can scan labels with your phone's camera app or with readykit's own **Scan** page (see
  [Scanning](scanning.md)). If you installed readykit and you are offline, a scanned label opens
  the location in the offline copy.
