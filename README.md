# lag

The library measures the lag of the main thread in browser apps, on the devices of real users. It exports the results as OpenTelemetry metrics and events.

Each monitor measures one signal, for example blocked time, queueing delay, hangs, frame delays, input latency (INP) or the Core Web Vitals of each page view. The library calibrates each probe against the browser and the operating system. It discards each sample that a hidden page, a frozen page or a system suspend makes incorrect.

The [website](https://mark1russell7.github.io/lag/) (`packages/site`) has the documentation, the thesis, the research, the test results and a live playground.

## Packages

| Package | Folder | What it does |
| --- | --- | --- |
| [`@mark1russell7/lag`](packages/lag/README.md) | `packages/lag` | The package on npm. The monitors, the measurement conditions, the metric catalog, the browser adapter and `setupAllMonitors()`. It has no DOM or OpenTelemetry dependency. |
| `@mark1russell7/lag/worker` | `packages/lag/src/worker` | The second entry point of the package: the Web Worker of the worker-lag monitor. It sends heartbeats, detects hangs and keeps the hang journal in IndexedDB. |
| `@lag/load` | `packages/load` | Synthetic main-thread load for the tests and the playground. |
| `@lag/report` | `packages/report` | The data format of the test reports, and the converters from Vitest, Istanbul and Stryker. |
| `@lag/site` | `packages/site` | The website. |
| Integration tests | `packages/lag-integration-tests` | The browser tests in Chromium, Firefox, WebKit and Chrome (Vitest browser mode and Playwright): stress profiles, CDP tests, a cross-origin-isolated project, the web-vitals oracle, the overhead benchmark and the soak test. |
| Scripts | `packages/scripts` | `pnpm new`, `pnpm results`, `pnpm readme:metrics` and the other scripts of the repository. |

The other packages are private packages of the workspace. They are not on npm.

## Usage

```sh
npm install @mark1russell7/lag
```

This example uses [otel-ts](https://github.com/mark1russell7/otel-ts). It is not on npm: install it with `npm install github:mark1russell7/otel-ts`. The [package README](packages/lag/README.md) has an example with the OpenTelemetry SDK.

```ts
import { createInstanceId, init } from "@mark1russell7/otel-ts";
import { createBrowserDeps, createOtelEventSink, createOtelLoggerAdapter, setupAllMonitors } from "@mark1russell7/lag";
import { createLagWorker } from "@mark1russell7/lag/worker";

const endpoint = "http://localhost:4318";
const serviceInstanceId = createInstanceId();

const otel = init({ serviceName : "shop", serviceInstanceId, endpoint, histogramAggregation : "exponential" });

const worker = createLagWorker();
const monitors = setupAllMonitors(createBrowserDeps(window, {
    meter : otel.getMeter("lag"),
    logger : createOtelLoggerAdapter(otel.getLogger("lag")),
    events : createOtelEventSink(otel.getLogger("lag-events")),
    worker,
    workerHangReport : {
        url : `${endpoint}/v1/logs`,
        resource : { "service.name" : "shop", "service.instance.id" : serviceInstanceId },
    },
    pageContext : () => ({ "session.id" : otel.getSessionId() }),
}));

// Record the pending values of the monitors before each export
otel.onBeforeFlush(() => monitors.flush());

// Later
monitors.stop();
worker.terminate();
```

`createBrowserDeps()` examines each browser API. Thus each browser gets the monitors that it can support. For example, Safari has no `requestIdleCallback`, so the idle monitor does not start there.

The worker sends its hang reports without the OpenTelemetry SDK, because the main thread cannot operate during a hang. `workerHangReport.resource` gives the reports the same `service.instance.id` as the page, and `pageContext` gives them the session ID. Then a query can join the hang reports with the telemetry of the page.

`createLagWorker()` needs a bundler with module workers (`new Worker(new URL(...), { type: "module" })`), for example Vite or webpack 5. In the Vite dev server, exclude `@mark1russell7/lag/worker` from `optimizeDeps`. The [package README](packages/lag/README.md#vite) shows the setting.

You can also use each monitor alone, as a class (`new DriftLag(...)`) or through its factory (`createInstrumentedDriftLag(deps, conditions)`). A factory gives a `MonitorHandle` with an error boundary and a `stop()`.

## Metrics

All durations of the metrics are in seconds, by the naming rules of OpenTelemetry. The values in the events and in the spans are in milliseconds.

All metrics are counters or histograms. The attributes have a small, fixed set of values. Details with many values (CSS selectors, URLs, IDs) go into the events. The table comes from the metric catalog (`packages/lag/src/metric-catalog.ts`): do not edit it here. Use `pnpm readme:metrics` to make it again.

<!-- metrics:start -->
| Monitor | Metric | Type | Unit | Attributes | Description |
| --- | --- | --- | --- | --- | --- |
| DriftLag | `lag.drift.delay` | histogram | `s` | `source` | The lag of one window (approximately 100 ms) of chained timeouts: its duration minus the idle duration of its steps. Each block of the main thread in the window adds to the lag. The attribute `source` marks a value of one long step of throttled timers: that value can be false, because one timer that wakes off the grid gives the same steps as a block. |
| DriftLag | `lag.drift.unread_steps` | counter | `{step}` | `mode`, `page` | The number of throttled steps that were too long for the grid and gave no value, by the reason. During the throttling, no value does not tell that no block occurred: this count tells that a step was not read. A block that ends before the next step of the grid changes no step, so this count does not see it. |
| DriftLag | `lag.drift.throttle_starts` | counter | `{start}` | `page` | The number of times that DriftLag found throttled timers on a visible page. The attribute page is unchanged when no change was seen for 30 s or more (the document, animations, scroll and media). In Safari on macOS, such a page can get the grid of 1 s. It is changed after a more recent change, and not-read with no change clock. |
| DriftLag | `lag.drift.baseline` | histogram | `s` |  | The idle duration of one timer step: the mean of the recent steps that are not blocks. An increase needs a probe that shows an idle thread. It is the timer granularity of the browser and the operating system. DriftLag subtracts it. |
| MacrotaskLag | `lag.macrotask.delay` | histogram | `s` |  | The time that a zero-delay timeout waits in the task queue. The monitor measures one sample every 5 seconds. |
| MeasurementConditions | `lag.samples.discarded` | counter | `{sample}` | `reason` | The number of samples that a monitor did not record because the measurement window was not valid. |
| MeasurementConditions | `lag.stalls` | counter | `{stall}` | `kind` | The number of stall episodes: very long samples (5000 ms or more) of all monitors whose windows overlap count as one episode. A hang has no evidence of a suspend. A suspend has evidence that the system stopped. |
| MeasurementConditions | `lag.stall.duration` | histogram | `s` | `kind` | The duration of each stall episode: its longest sample. |
| WorkerLagMonitor | `lag.worker.main_block` | histogram | `s` |  | The time that a worker heartbeat waited for the main thread. This is main-thread blocking, measured from outside the main thread. |
| WorkerLagMonitor | `lag.worker.self_lag` | histogram | `s` |  | The lateness of the heartbeat timer of the worker. A high value shows that the worker itself did not operate. |
| WorkerLagMonitor | `lag.worker.clock_offset` | histogram | `s` |  | The absolute offset between the worker clock and the main-thread clock, from the clock synchronization exchange. |
| WorkerLagMonitor | `lag.main_thread.hangs` | counter | `{hang}` | `outcome` | The number of main-thread hangs that the worker detected. In a hang, the main thread does not acknowledge heartbeats. The outcome `abandoned` means that the page closed or crashed during the hang. The next page of the origin reports it from the hang journal. Another open page of the origin, or the page itself at its close, can also report it (PeerHangWatch). |
| WorkerLagMonitor | `lag.main_thread.hang.duration` | histogram | `s` | `outcome` | The duration of each main-thread hang. For an abandoned hang, the duration until the worker saw the hang for the last time. Without a record of the worker, it is the duration from the last heartbeat of the page to its end. |
| LongAnimationFrameMonitor | `lag.loaf.blocking` | histogram | `s` |  | The blocking duration of each long animation frame. |
| LongAnimationFrameMonitor | `lag.loaf.duration` | histogram | `s` |  | The total duration of each long animation frame. |
| EventTimingMonitor | `lag.event.duration` | histogram | `s` | `interaction` | The duration of each interaction event of 16 ms or more, from input to the next paint. |
| EventTimingMonitor | `lag.event.input_delay` | histogram | `s` | `interaction` | The time from the input to the start of the event handlers. |
| EventTimingMonitor | `lag.event.processing` | histogram | `s` | `interaction` | The time that the event handlers used to process the event. |
| EventTimingMonitor | `lag.event.presentation_delay` | histogram | `s` | `interaction` | The time from the end of the event handlers to the next paint. |
| LayoutShiftMonitor | `lag.layout_shift.score` | histogram | `1` |  | The score of each layout shift that did not follow user input. |
| PageViewVitals | `lag.web_vital.inp` | histogram | `s` | `navigation_type` | Interaction to Next Paint (INP) for each page view. |
| PageViewVitals | `lag.web_vital.cls` | histogram | `1` | `navigation_type` | Cumulative Layout Shift (CLS) for each page view, in browsers that have layout-shift entries. |
| PageViewVitals | `lag.web_vital.lcp` | histogram | `s` | `navigation_type` | Largest Contentful Paint (LCP) for each page view. |
| PageViewVitals | `lag.web_vital.fcp` | histogram | `s` | `navigation_type` | First Contentful Paint (FCP) for each page view. |
| PageViewVitals | `lag.web_vital.ttfb` | histogram | `s` | `navigation_type` | Time to First Byte (TTFB) for each page view. A restore from the back/forward cache and a soft navigation have no network response and get 0, as in web-vitals. A page without a navigation entry gets no value. |
| FrameTimingMonitor | `lag.frame.delta` | histogram | `s` |  | The time between two animation frame callbacks. |
| FrameTimingMonitor | `lag.frames` | counter | `{frame}` | `outcome` | The number of delivered frames and the estimated number of dropped frames. |
| IdleAvailabilityMonitor | `lag.idle.time_remaining` | histogram | `s` |  | The idle time that was available when an idle callback started. |
| IdleAvailabilityMonitor | `lag.idle.gap` | histogram | `s` |  | The time between two idle callbacks. |
| IdleAvailabilityMonitor | `lag.idle.callbacks` | counter | `{callback}` | `timed_out` | The number of idle callbacks. A callback that timed out started because no idle period came before its timeout. |
| SchedulingFairnessMonitor | `lag.scheduling.microtask` | histogram | `s` |  | The latency of a queueMicrotask callback. This value stays near 0 and is a baseline. |
| SchedulingFairnessMonitor | `lag.scheduling.macrotask` | histogram | `s` |  | The latency of a zero-delay timeout. |
| SchedulingFairnessMonitor | `lag.scheduling.message_channel` | histogram | `s` |  | The latency of a MessageChannel message. |
| MemoryMonitor | `lag.memory.used` | histogram | `By` | `source` | The used heap memory of each sample. |
| MemoryMonitor | `lag.memory.usage` | histogram | `1` |  | The used heap divided by the heap limit. Only the legacy source supplies the limit. |
| ComputePressureMonitor | `lag.pressure.state` | histogram | `1` | `source` | The compute pressure state of each record: 0 nominal, 1 fair, 2 serious, 3 critical. |
| GCSignalDetector | `lag.gc.events` | counter | `{gc}` |  | The number of garbage collections that the detector saw. |
| LifecycleStateMachine | `lag.lifecycle.transitions` | counter | `{transition}` | `from`, `to`, `trigger` | The number of page lifecycle transitions. A restore from the back/forward cache always counts, with the trigger pageshow, also when the state does not change (Chromium makes the page visible before pageshow). |
| TimerThrottleDetector | `lag.timer.calibrations` | counter | `{calibration}` | `throttled` | The number of timer calibration rounds. A throttled round shows that the browser slowed the timers. |
| ClockReliabilityChecker | `lag.clock.resolution` | histogram | `s` |  | The resolution of performance.now(). The checker measures it one time for each page. |
| ClockDriftMonitor | `lag.clock.skew` | histogram | `s` |  | The absolute difference between Date.now() and the absolute monotonic clock (timeOrigin from the start plus performance.now()). |
| ClockDriftMonitor | `lag.clock.jumps` | counter | `{jump}` | `direction`, `kind` | The number of discontinuities between the wall clock and the monotonic clock: a suspend (the monotonic clock stopped while the device slept) or a step of the system clock. |
| BrowserReportMonitor | `lag.browser_reports` | counter | `{report}` | `type` | The number of reports from the Reporting API, for example interventions and deprecations. |
| SharedLivenessMonitor | `lag.liveness.block` | histogram | `s` |  | The duration of each main-thread block that a worker saw through shared memory. |
| LongCallbackMonitor | `lag.long_callback.duration` | histogram | `s` | `source_kind` | The duration of each long callback that the callback hook of async-browser-context measured (50 ms or more by default): a timer, a promise reaction, an event listener, an observer, a stream method, a lock callback, an animation frame callback or the step of an async function after an await. A callback that a long callback starts synchronously is in both durations. Only with the add-on @mark1russell7/lag/async-context. |
| recordEventLoop | `lag.event_loop.blocks` | counter | `{block}` |  | The number of blocks of the event loop of Node.js: the long tasks of a service. A block is a gap between two ticks of the timer of the watch that is longer than the limit (50 ms by default). Only with the entry @mark1russell7/lag/node. |
| recordEventLoop | `lag.event_loop.block.duration` | histogram | `s` |  | The duration of each block of the event loop of Node.js, in seconds: the gap between the two ticks of the timer around it. A block of d s gives a value from d to d plus the resolution (10 ms by default). Only with the entry @mark1russell7/lag/node. |
<!-- metrics:end -->

## Design rules

- **Calibrated probes.** A timer step takes longer than its requested delay, also on an idle page. DriftLag subtracts the idle step duration of its environment. On an idle page, the old probe reported 16 ms of lag for each 100 ms window in Chromium and 211 ms in Firefox and WebKit. The calibrated probe reports less than 0.5 ms.
- **Valid samples only.** Timer, frame and idle monitors pause while the page is hidden or frozen. A sample that overlaps a hidden, frozen or suspended interval is discarded and counted in `lag.samples.discarded`.
- **An outside observer.** A Web Worker sends heartbeats from its own timer. During a main-thread hang, the worker reports the hang itself.
- **No lost hangs.** A page that closes during a hang is reported as an abandoned hang. The report comes from the hang journal of the worker, from another open page of the origin, or from the page itself at its close. The last two ways also operate in WebKit and Safari, where a worker cannot write or send during a hang.
- **The page view as the unit.** Each event has the ID of its page view.
- **Low-cardinality attributes.** Each distinct set of attributes is a separate series. Measured values, timestamps and IDs are not attributes.
- **Full teardown.** `stop()` releases each timer, listener, observer and worker loop. The tests make sure that no timer or listener stays.
- **No globals in the core.** Only `createBrowserDeps()` reads the browser globals. All other parts get their dependencies as arguments, so that the unit tests can use fake time.

## Development

```sh
pnpm install
pnpm build              # tsc -b
pnpm typecheck          # build, then type-check the tests
pnpm test               # unit tests (fake timers)
pnpm test:browser       # browser tests in all engines, without Docker
pnpm lint:ste           # the writing rules of the README, the site and the TSDoc comments
```

`pnpm lint:ste` starts [`@mark1russell7/ste-lint`](https://github.com/mark1russell7/ste-lint), a linter for the writing rules of ASD-STE100 Simplified Technical English. It has its own repository, because other repositories use it too.

To add a package, use `pnpm new --name <name> --config <config>`, then `pnpm install`. Do not write `package.json` files yourself. The command adds the devDependencies that the config needs, for example `@types/node` for `node`. It does not write into an existing folder, except with `--force`.

The Grafana stack (Alloy, Mimir, Loki, Tempo and Grafana) is in [grafana-infra](https://github.com/mark1russell7/grafana-infra). The OpenTelemetry setup is in [otel-ts](https://github.com/mark1russell7/otel-ts).

[Tests](#tests) lists each test kind and its script.

## Tests

Vitest operates all tests. The browser tests use Playwright. Install the Playwright browsers before the first browser test:

```sh
pnpm --filter @lag/integration-tests exec playwright install chromium firefox webkit
```

| Test kind | Script | What the tests examine |
| --- | --- | --- |
| Unit tests | `pnpm test` | The logic of each monitor in Node, with fake timers. These tests also cover `@lag/load`, `@lag/report` and `@lag/scripts`. |
| Coverage | `pnpm coverage` | The unit-test coverage of `@mark1russell7/lag`. The script writes `packages/lag/coverage/coverage-summary.json`. It fails below the thresholds. |
| Mutation tests | `pnpm mutation` | Stryker changes the code of `@mark1russell7/lag` and starts the unit tests again. A change that no test finds is a surviving mutant. |
| Browser tests | `pnpm test:browser` | The monitors in Chromium, Firefox, WebKit and Chrome. The script also starts the CDP tests, the back/forward cache tests and the cross-origin-isolated tests. |
| Chromium tests | `pnpm test:chromium` | The browser tests in Chromium only. This script is the fast check. |
| CDP tests | `pnpm --filter @lag/integration-tests test:cdp` | Frozen pages, hidden pages, CPU throttling and compute pressure, through the Chrome DevTools Protocol. |
| Back/forward cache tests | `pnpm --filter @lag/integration-tests test:bfcache` | A page with the library stays in the back/forward cache of Chromium while another page of the origin sends messages. |
| Cross-origin-isolated tests | `pnpm --filter @lag/integration-tests test:coi` | Shared memory, the fine clock and `measureUserAgentSpecificMemory()` on a cross-origin-isolated page. |
| Overhead benchmark | `pnpm test:overhead` | The main-thread CPU time and the callbacks of all monitors on an idle page, against their budgets. |
| Soak test | `pnpm test:soak` | All monitors for 3 minutes under a mixed workload. The heap must not grow without limit. `stop()` must release each timer. |
| Safari tests | `pnpm --filter @lag/integration-tests test:safari` | The browser tests in the real Safari, through safaridriver. Only on macOS: enable it one time with `sudo safaridriver --enable`. |
| iOS tests | `pnpm --filter @lag/integration-tests test:ios` | The browser tests in Safari on iOS, in the iOS Simulator. Only on macOS with Xcode: boot a simulator, and set `LAG_IOS_UDID` to its UDID. |
| E2E tests | `pnpm test:e2e` | The export to the Grafana stack. The script starts the stack with Docker Compose. |
| Test results | `pnpm results` | All test kinds, without the soak test and the E2E tests. The results go to the site. |

A test that needs an API of one engine skips itself in the other engines. The test report shows the reason.

To change the duration of the soak test, set `LAG_SOAK_MS` to a value in milliseconds. This example sets 10 minutes in PowerShell:

```powershell
$env:LAG_SOAK_MS = 600000; pnpm test:soak
```

In Bash, put the variable before the command:

```sh
LAG_SOAK_MS=600000 pnpm test:soak
```

To show the test results on the site, do these steps:

1. Use `pnpm results`.
2. Use `pnpm --filter @lag/site dev`.
3. Open the Results page.

`pnpm results` writes the results to `packages/site/public/data/results/`. Git ignores this folder. The script includes the latest Stryker report if it exists.

To include the soak test, the E2E tests, Safari or Safari on iOS (on macOS), add `--soak`, `--e2e`, `--safari` or `--ios` to `pnpm results`. The browser tests operate one project at a time, as in CI. To operate only some projects, add `--projects=<names>`, for example `--projects="browser (firefox),coi (firefox)"`.

GitHub Actions starts the build, the unit tests, the coverage, the browser tests and the site checks for each push and pull request (`ci.yml`). `e2e.yml` and `mutation.yml` start each week. You can also start them manually. `release.yml` publishes `@mark1russell7/lag` to npm when a new version in `packages/lag/package.json` is merged to `main`. `RELEASING.md` tells the procedure.

## AI-assisted text

An AI model (Claude, from Anthropic) wrote most of the text and the code of this repository, under the direction of the author. The tests, the mutation tests and the STE linter examine them. The STEMG of ASD-STE100 asks for this disclosure in its white paper on STE and artificial intelligence (June 2026).
