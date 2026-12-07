# Issue 79: independent wedding booking slice

The main checkout for this slice is e2a80d077189b6ba90c9575a5a8dae87eb115040. The wedding page client imported the booking modal synchronously, and that modal imported the planner synchronously. The page now requests the modal module when a package is selected, retains it after loading to allow the existing exit animation, and provides a cancellable loading/error state. No byte reduction is asserted without a production build and chunk inspection.

The locally available issue-74, issue-76 and issue-77 branch diffs cover home/layout, gallery and celebration images, and motion core respectively; the issue-78 branch covers performance QA scripts and documentation. This slice does not edit those paths. The local checkout does not establish the exact PR 83/84 heads independently, so their final path overlap still needs confirmation during integration.

Local verification is limited: this checkout has no lockfile or installed dependencies. `npm ci` fails because the lockfile is absent; the targeted Vitest command cannot start without Vitest. An attempt to install dependencies without a lockfile stalled and was stopped. Production route estimates, chunk transfer sizes, browser behavior, and integrated EN/AR acceptance remain unmeasured and must be checked at the exact head. No production service was accessed.
