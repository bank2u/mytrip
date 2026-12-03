// Offline support for this trip's expense page; the logic is shared.
// The cache name must be unique to the trip. Keeps the name the first
// Taipei app used, so its old v1 cache is cleared on update.
self.EXPENSE_CACHE = "taipei-2026-expense";
importScripts("../../expense/sw-core.js");
