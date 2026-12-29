# StudSnap prices

Makes the daily price list for the StudSnap app from [Brick Owl](https://www.brickowl.com) prices, with their permission.

- `build.mjs` makes the list, `test.mjs` checks it with made-up data.
- It runs once a day and publishes with GitHub Pages. If a run fails, the last good list stays online.
- The Brick Owl key is the repository secret `BRICKOWL_KEY`. It is never in the code or the list.
