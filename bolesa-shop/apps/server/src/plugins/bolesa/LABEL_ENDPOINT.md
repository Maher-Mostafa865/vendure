# Bolesa shipping label

Bolesa returns `label_url` on the airway bill. When that value is an http(s) URL, the Admin order page opens it. Vendure does not download or proxy the PDF.

- `labelAvailability: unavailable` — Bolesa did not return a URL
- `labelAvailability: url_present` — `labelUrl` is stored and the order page can open it

`labelUrl` is on the Admin `BolesaShipment` query only. It is not on the Shop API.

A Phase 0 probe of a fabricated key on the CDN bucket returned HTTP 403. Real labels under the public labels path open in the browser, which is what the order page uses.
