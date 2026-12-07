# Scanning

Scan a product barcode to find the item it belongs to, or to add a new item with that code. Scanning
also opens readykit's own location QR labels.

![Scanning on a phone](../images/phone-scan.png)

## Scan a code

Open **Scan** (in the top bar). Then either:

- **Scan with the camera**: point the camera at the code. **Stop** turns the camera off.
- **Read from a photo**: take a picture of the code, or choose one you already have. This needs no
  camera permission.
- **…or type the code**: type the digits and choose **Look up**.

The camera needs a secure (HTTPS) connection and your permission. If the browser cannot use the
camera, readykit says so; take a photo or type the code instead. Reading from a photo works either
way.

## What happens next

- **One item has the code**: readykit opens that item, with "Scanned …" at the top. From there you
  can **Use** it, add a batch or **Inspect** it.
- **A readykit location label**: the location opens.
- **Nothing in the collection has the code**: you can
  - choose **Create an item with this code** to open the new-item form; the code is added to the new
    item when you save it, or
  - pick an item under **…or add the code to an item you already have** and choose **Add to item**.
    Next time, scanning the code opens that item.

An item can have several codes, but each code belongs to only one item in a collection. To add or
remove codes by hand, see [Items](items.md#barcodes-on-an-item).

## Product lookup on Open Food Facts

If the server administrator has turned on **Look up barcodes on Open Food Facts**, a scan of an
unknown product code also asks [Open Food Facts](https://world.openfoodfacts.org), a free, open
database of food products.

- When the product is known, the scan page shows its name, brand and size, and **Create an item with
  this code** fills them into the new-item form (the brand goes into **Notes**). Check the details
  before saving; they come from open data.
- When it is not known, the page says "Open Food Facts does not know this product." and you fill in
  the form yourself.

Only the scanned code is sent, only for product codes of 8 to 14 digits, and only when no item in
your collection already has that code. The lookup is off unless the administrator turns it on.
