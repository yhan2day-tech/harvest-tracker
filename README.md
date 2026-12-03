# Harvest Tracker

Harvest Tracker is a free offline-first PWA for recording hydroponic transplant locations and calculating expected harvest dates 35 days later.

## Features

- Greenhouse, NFT, PVC wall, tower, and channel location lists
- Automatic 35-day expected harvest calculation
- Editable transplant rows that recalculate the harvest date when revised
- Due, overdue, and due-soon status
- Local browser storage with migration from the original ZIP version
- Optional Android notifications checked when the app opens or returns to the foreground
- Offline PWA installation
- Harvest Orders: weekly, per-crop coverage from scheduled batches and orders. Add expected sellable heads to a batch; actual counts replace the estimate. Orders in packs are converted using the heads per pack saved with that order. A week can have a timing gap even when the total is enough. Data stays in the current browser; older HydroCheck order records are not moved automatically.

Browser-only apps cannot guarantee a notification exactly 35 days later while fully closed. Harvest Tracker checks due dates whenever it is opened, returns to the foreground, and hourly while it remains open.
