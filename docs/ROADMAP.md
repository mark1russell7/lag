# Roadmap

This file is the plan of the lag repository. The Status page of the site reads it. The [change log](../packages/lag/CHANGELOG.md) of the package tells what each version changed.

| ID | Item | Status | Summary |
| --- | --- | --- | --- |
| L1 | The watch of the event loop of Node.js | done, 2026-11-22 | The entry `@mark1russell7/lag/node` gives a record of each span of the event loop, with its delay histogram and each block over a limit. A span also has the busy part of the loop. |
| L2 | The cause of a block on Node.js | done, 2026-11-24 | Each block has its CPU time, its major page faults and the time of the garbage collector. A block with little CPU time waited. |
| L3 | The blocks of Node.js as OpenTelemetry metrics | in progress | The watch gives its blocks to a meter, so a service needs no code of its own for them (#241). |
| L4 | The metric names follow the OpenTelemetry naming rules | in progress | The metrics get dotted names, as the semantic conventions ask. This is a breaking change of the package, thus it is a new minor version before 1.0 (#259). |
| L5 | The dashboards and alerts read the new metric names | blocked by L4 | Each dashboard and each alert that reads an old metric name changes in the same step as the release of L4 (#261). |
| L6 | The option `reads` of `watchEventLoop()` | in progress | An option names the reads that the watch takes. A service that needs only the delay does not pay for the other reads (#260). |
| L7 | Safari on iOS is a gate of each pull request | blocked by the simulator | The simulator of the macOS runner cannot always open its WebDriver session. The job reports and does not gate. The patch `notes/ios-own-workflow.patch` moves it to its own workflow, where its failure shows. Apply the patch before 2027-01-11, and then remove its file. A weekly count of its open sessions shows when it can gate (#262). |
| L8 | Safari on macOS is a gate of each pull request | done, 2026-12-12 | The Safari job stops a merge when a browser test fails (#242). |
| L9 | The versions come from Changesets | done, 2026-12-18 | A pull request adds a changeset, and a version pull request collects them (#250). |
| L10 | Each tsconfig extends a shared preset | done, 2026-12-22 | Each package extends a preset of `@mark1russell7/cue`. The local copy of the presets is gone, and no package turns off a strict option. |
| L11 | Each script is TypeScript | done, 2026-12-22 | The scripts of the iOS jobs and the service worker of the browser tests are TypeScript. The rule for a second run of the iOS tests has unit tests. |
| L12 | Source packages | done, 2026-12-22 | The packages import the TypeScript of each other. Only the published package of lag points at its build. |
| L13 | The shared Pages workflow deploys the site | done, 2026-12-27 | The Pages workflow gives the reports of its browser jobs to the shared workflow of the template, which builds, checks and deploys the site. A pull request checks the same site, from the same values in `.github/site.json`. |
| L14 | The test helpers come from a shared package | open | The local copy of the fake event target goes, and `rigor-testkit` gives it (#166). |
