# Changelog

## 0.6.3

### Patch Changes

- Release the files that the current dependencies build. The shipped files differed from npm at the same version, and no code of the package changed (a dependency or tool update).

## 0.6.2

### Patch Changes

- cc5e939: The option `reads` of `watchEventLoop()` names the reads that the watch takes (`busy`, `cpu`, `faults` and `gc`). The default is all reads, as before.

## 0.6.1

### Patch Changes

- 06e9d1a: The sources declare each class field as a field, not as a parameter of the constructor. A tool that only removes the types can now read `src`. The API and the behavior do not change.

## 0.6.0

### Minor Changes

- 38f2ec7: The 45 metrics follow the naming rules of OpenTelemetry. This is a breaking change for each query, dashboard and alert that reads an old name. Before 1.0.0, a breaking change raises MINOR.
  
  #### Changed
  
  - **The 45 metrics follow the naming rules of OpenTelemetry.** The old names had the prefix `lag_`, underscores between the parts and the suffix `_histogram` on each histogram. The new names have the prefix `lag.` and dots between the parts. They have no kind and no unit. The export to Prometheus makes the Prometheus form: Mimir changes each dot to an underscore, for example `lag.drift.delay` is the series `lag_drift_delay`.
    - **Each duration has the unit `s`, not `ms`.** The values and the bucket boundaries of the 28 duration histograms are in seconds. A query that used the unit `ms` must use seconds, for example the sum of `lag.drift.delay` is the blocked time in seconds. The values of the events (`duration_ms` and so on) and the values of the monitors in code (`getBaselineMs()` and so on) stay in milliseconds.
    - A test of the catalog refuses a name of the old form, a kind or a unit in a name, and the unit `ms`.
    - The experiments, the integration tests and the site follow the new names. The reader of the iOS log accepts the key of the old name too.
  
  #### Deprecated
  
  - **`withLegacyMetricNames(meter)` and `LEGACY_METRIC_NAMES` of `@mark1russell7/lag/meters`.** The meter records each metric under its new name and under its old name. A duration under an old name is in milliseconds, with the old bucket boundaries. A dashboard or an alert can stay on the old names for one MINOR version. Version 0.7.0 removes both.
  
  #### The map from each old name to its new name
  
  | Old name | New name | Unit |
  |---|---|---|
  | `lag_drift_histogram` | `lag.drift.delay` | `ms` to `s` |
  | `lag_drift_unread_steps` | `lag.drift.unread_steps` | `{step}` |
  | `lag_drift_throttle_starts` | `lag.drift.throttle_starts` | `{start}` |
  | `lag_drift_baseline_histogram` | `lag.drift.baseline` | `ms` to `s` |
  | `lag_macrotask_histogram` | `lag.macrotask.delay` | `ms` to `s` |
  | `lag_samples_discarded` | `lag.samples.discarded` | `{sample}` |
  | `lag_stalls` | `lag.stalls` | `{stall}` |
  | `lag_stall_duration_histogram` | `lag.stall.duration` | `ms` to `s` |
  | `lag_worker_main_block_histogram` | `lag.worker.main_block` | `ms` to `s` |
  | `lag_worker_self_lag_histogram` | `lag.worker.self_lag` | `ms` to `s` |
  | `lag_worker_clock_offset_histogram` | `lag.worker.clock_offset` | `ms` to `s` |
  | `lag_main_thread_hangs` | `lag.main_thread.hangs` | `{hang}` |
  | `lag_main_thread_hang_duration_histogram` | `lag.main_thread.hang.duration` | `ms` to `s` |
  | `lag_loaf_blocking_histogram` | `lag.loaf.blocking` | `ms` to `s` |
  | `lag_loaf_duration_histogram` | `lag.loaf.duration` | `ms` to `s` |
  | `lag_event_duration_histogram` | `lag.event.duration` | `ms` to `s` |
  | `lag_event_input_delay_histogram` | `lag.event.input_delay` | `ms` to `s` |
  | `lag_event_processing_histogram` | `lag.event.processing` | `ms` to `s` |
  | `lag_event_presentation_delay_histogram` | `lag.event.presentation_delay` | `ms` to `s` |
  | `lag_layout_shift_histogram` | `lag.layout_shift.score` | `1` |
  | `lag_web_vital_inp_histogram` | `lag.web_vital.inp` | `ms` to `s` |
  | `lag_web_vital_cls_histogram` | `lag.web_vital.cls` | `1` |
  | `lag_web_vital_lcp_histogram` | `lag.web_vital.lcp` | `ms` to `s` |
  | `lag_web_vital_fcp_histogram` | `lag.web_vital.fcp` | `ms` to `s` |
  | `lag_web_vital_ttfb_histogram` | `lag.web_vital.ttfb` | `ms` to `s` |
  | `lag_frame_delta_histogram` | `lag.frame.delta` | `ms` to `s` |
  | `lag_frames` | `lag.frames` | `{frame}` |
  | `lag_idle_time_remaining_histogram` | `lag.idle.time_remaining` | `ms` to `s` |
  | `lag_idle_gap_histogram` | `lag.idle.gap` | `ms` to `s` |
  | `lag_idle_callbacks` | `lag.idle.callbacks` | `{callback}` |
  | `lag_scheduling_microtask_histogram` | `lag.scheduling.microtask` | `ms` to `s` |
  | `lag_scheduling_macrotask_histogram` | `lag.scheduling.macrotask` | `ms` to `s` |
  | `lag_scheduling_message_channel_histogram` | `lag.scheduling.message_channel` | `ms` to `s` |
  | `lag_memory_used_bytes_histogram` | `lag.memory.used` | `By` |
  | `lag_memory_usage_ratio_histogram` | `lag.memory.usage` | `1` |
  | `lag_pressure_state_histogram` | `lag.pressure.state` | `1` |
  | `lag_gc_events` | `lag.gc.events` | `{gc}` |
  | `lag_lifecycle_transitions` | `lag.lifecycle.transitions` | `{transition}` |
  | `lag_timer_calibrations` | `lag.timer.calibrations` | `{calibration}` |
  | `lag_clock_resolution_histogram` | `lag.clock.resolution` | `ms` to `s` |
  | `lag_clock_skew_histogram` | `lag.clock.skew` | `ms` to `s` |
  | `lag_clock_jumps` | `lag.clock.jumps` | `{jump}` |
  | `lag_browser_reports` | `lag.browser_reports` | `{report}` |
  | `lag_liveness_block_histogram` | `lag.liveness.block` | `ms` to `s` |
  | `lag_long_callback_duration_histogram` | `lag.long_callback.duration` | `ms` to `s` |

### Patch Changes

- 38f2ec7: **The blocks of the event loop of Node.js as OpenTelemetry metrics.** The new function `recordEventLoop(meter, options?)` of the entry `@mark1russell7/lag/node` records each block as it occurs.
  - The counter `lag.event_loop.blocks` counts the blocks. The histogram `lag.event_loop.block.duration` gets the duration of each block, in seconds, with the bucket boundaries `HISTOGRAM_BOUNDARIES.duration`.
  - The two names follow the naming rules of OpenTelemetry: dots between the parts, and no kind and no unit in the name.
  - The metrics have no attributes. Thus each service has one series of each.
  - The semantic conventions have no name for a block. Their metrics of the event loop (`nodejs.eventloop.delay.*`, `nodejs.eventloop.utilization`, `nodejs.eventloop.time`) come from the runtime instrumentation of Node.js.
  - The new types are `EventLoopMetrics`, `EventLoopMetricsOptions` and `EventLoopMetricsDeps`.

## 0.5.4

### Added

- **The cause of each block of `watchEventLoop()`.** Each block on Node.js has three new optional fields.
  - The field `cpuMs` is the CPU time of the thread in the block. A block with much less CPU time than its length waited.
  - The field `majorFaults` is the count of the major page faults of the process in the block. Each fault is a read of a page from the disk, for example from swap.
  - The field `gcMs` is the time of the pauses of the garbage collector in the block.
  - The new optional dependencies `cpu`, `faults` and `gc` of `EventLoopWatchDeps` give these values. Deps without them give blocks with no such fields, as before.
  - The new types are `GcPause` and `GcPauses`.

## 0.5.3

### Added

- **The busy part of the event loop in each span of `watchEventLoop()`.** The new field `busy` of a span has `activeMs`, `idleMs` and `utilization` (the active part, from 0 to 1), from `performance.eventLoopUtilization()`.
  - The new optional dependency `activity` of `EventLoopWatchDeps` gives the activity of the loop. Deps without it give spans with no busy part, as before.
  - The new types are `LoopBusy` and `LoopActivity`.

## 0.5.2

### Added

- **The entry `@mark1russell7/lag/node`: the watch of the event loop of Node.js.** `watchEventLoop()` gives a record of each span. The record has the histogram of `monitorEventLoopDelay`, the longest gap of the timer of the watch, and each block over a limit.
  - A block has the shape of the block records of the browser monitors: `startedAt` (the tick before the block) and `durationMs`.
  - The watch uses `unref()` on each timer. Thus the watch does not keep the process alive.
  - The other entries get no Node.js types. Thus their build fails on an import of a `node:` module.

## 0.5.1

### Fixed

- **`AttributeValue` keeps its form with `@opentelemetry/api` 1.10.** The type is a primitive, or an array of primitives of one type. In 1.10, the `AttributeValue` of the API is an alias of `AnyValue` (`unknown`). So the `Logger` of `@opentelemetry/api-logs` did not fit `OtelLogger`, and `createOtelLoggerAdapter(otel.getLogger(...))` and `createOtelEventSink(...)` gave type errors. lag defines the type itself, with the form of 1.9. With 1.9, the type does not change.

## 0.5.0

### Changed

- **The types `Meter`, `Histogram`, `Counter`, `Attributes`, `AttributeValue`, `InstrumentOptions`, `InstrumentAdvice` and `OtelSpanContext` come from `@opentelemetry/api`.** They are narrow forms of the types of the API, as types only, so the bundle gets no code from it. `@opentelemetry/api` 1.9 or later is a new optional peer dependency. A TypeScript project that uses the types of lag without `@opentelemetry/api` gets type errors, so this release is a breaking change. Install `@opentelemetry/api`. `InstrumentOptions` now also takes the other fields of `MetricOptions`, for example `valueType`.

### Added

- **The entry `@mark1russell7/lag/meters`: the meter combinators.** `fanOutMeter()` records into each meter of a list. A tee is a fan-out of two meters. The entry also has `createForwardingMeter()`, `createMeterReceiver()`, `createNoopMeter()` and the meter types. The main entry keeps its exports.

## 0.4.2

### Added

- **The time since the last change of the page, at each start of the throttling.** In Safari on macOS, the timers of a page with no repaint go to the grid of 1 s. The log of the start has the field `sinceChangeMs`.
- **The counter `lag_drift_throttle_starts`, and the attribute `page` of it and of `lag_drift_unread_steps`.** The value `unchanged` means no change seen for 30 s or more. The value `changed` means a more recent change, and `not-read` means no change clock.
- **The change clock: `createPageChangeClock`, `domPageChanges`, `PAGE_CHANGE_EVENTS` and `IDLE_GRID_CHANGE_MS`.** `createBrowserDeps()` makes it from a `MutationObserver`, `document.getAnimations()`, and passive listeners for scroll and media events. The option `pageChanges: false` turns it off.
- **The option `sinceChangeMs` of `DriftLag`.** `onThrottle` and `onUnreadStep` get the time as a last argument.

A script cannot see a repaint. The clock does not see a canvas that draws or a style that changes on a hover, so `unchanged` does not prove that a step is not lag. The 30 s come from 4 rows on macOS CI runners, and they tell nothing about an iPhone.

## 0.4.1

### Added

- **The counter `lag_drift_unread_steps`, with the attribute `mode`.** During the throttling, no value does not tell that no block occurred. This counter tells that a throttled step was too long for the grid and gave no value. An idle page does not raise it in the replay.
- **The option `onUnreadStep` of `DriftLag`, and the type `UnreadStepMode`.**

The counter does not see a block that ends before the next step of the grid, because that block changes no step.

## 0.4.0

### Changed

**DriftLag reads throttled timers in a different way, so records change.** This applies to each release from 0.2.3 on. Older forms of the code are not replayed.

- **False lag falls, by default.** A task of more than 25 ms at the start of each throttled step made the check read a busy thread. The monitor then recorded the throttled steps as lag. In this release, the check goes on for not more than 500 ms, until it finds a free stretch of the thread.
- **Real blocks during the throttling read 0, by default.** On an idle page, they read 0 in earlier releases too. On a page with such a task, they read above their true size in earlier releases, for example 11281 ms for a block of 2.5 s. They read 0 in this release.

The evidence is a replay on a simulated clock, 4 simulator failures, no real iPhone. This entry does not say that any earlier value was wrong on a real device.

The check can keep the thread awake for longer. In the replay, its messages span at most 1.9 s per minute in place of 1.0 s, on a page whose own tasks keep the thread busy. An idle page does not change. This is a span of messages on a simulated thread. It is not a measure of a device or of its battery.

### Added

- **The option `recordThrottledSteps`, off by default.** With it, real blocks that read 0 start to read. The monitor records a long throttled step minus one step of the grid, when the next step shows that the step ended off the grid. This value is not above the block.
- **The mark `source: "throttled-step"`.** Each value of that rule has the mark in `lag_drift_histogram`, in the log and in the second parameter of `report`. A value with the mark can be false. One timer that wakes off the grid gives the same steps as a block, and the monitor cannot tell the two. That wake records a value of not more than its own delay, where earlier releases read 0.
- **`BusyTimeProbe.start(limitMs, freeLimitMs)` and `BusyTimeProbe.foundFreeStretch()`.** The new optional limit lets a chain go on until it finds a free stretch of the thread.

With the option, these limits stay:

- A block in the first steps of the throttling gives no value, because the monitor does not have the grid.
- A block that is not longer than 2.2 steps of the grid gives no value. With a grid of 60 s, most blocks give no value.

## 0.3.1

### Changed

- **DriftLag logs the busy time of a check.** A check of a long step that finds a busy thread gives a debug log with `stepMs` and `busyMs`. No record changes.

## 0.3.0

### Changed

- **The peer dependency `async-browser-context` goes from `^0.2.2` to `^0.3.0`.** The release train made this update, and the source of the package did not change. This entry was written after the release.

## 0.2.4

### Fixed

- **FrameTimingMonitor with throttled timers on a visible page.** Safari halves the frame rate of a page that it does not show ("visually idle", WebKit `AnimationFrameRate.cpp`). Each frame then counted as one dropped frame until the automatic interval followed, after up to 600 frames (20 s). Now DriftLag gives the state of its throttled timers to the measurement conditions, and the frame-timing monitor of `setupAllMonitors()` pauses while the timers are throttled. The new parts of the API are the option `onThrottle` of `DriftLag`, `setTimersThrottled()` of the measurement conditions, and `pauseWhileHidden(monitor, { throttled: true })`.

## 0.2.3

### Fixed

- **DriftLag with throttled timers on a visible page.** Safari makes the nested timers of a page that it does not show ("visually idle") wait for a grid of 1 s, while `visibilityState` stays "visible" (WebKit `Page::updateTimerThrottlingState`). DriftLag recorded each step of 1 s as lag. A GitHub macOS runner was in this state. Now, with `postTask`, DriftLag finds throttled timers: a step of 500 ms or more, after a long step, with a thread that was idle during more than half of a probe of 50 ms. Then it logs "DriftLag: the browser throttles the timers. The windows pause." and it records no windows. A shorter step, or a probe each 30 throttled steps that finds a busy thread, ends the throttling. A single block starts no probe. The metric names do not change.

### Changed

- **The probes of DriftLag operate for 50 ms or less.** `BusyTimeProbe.start(limitMs)` stops the chain of messages after that time. A message that waits at the limit still counts its full wait. A probe of a step of 40 ms or less examines all of the step, as before.
- **The window waits for one more step after a long step.** A window does not end at the first step of more than 40 ms of a row. Thus a throttled step cannot end a window before the check.

## 0.2.2

### Fixed

- **DriftLag in a frame off the screen.** In a frame (an iframe) that is fully off the screen, WebKit makes the nested timers wait approximately 1 s. Safari on macOS and iOS has this rule, also for a frame of the same origin. The `visibilityState` of the frame stays `visible`, thus DriftLag did not pause, and it recorded the wait as lag: 2473 ms in one window of a browser test. Now DriftLag pauses while its frame is off the screen, as the frame-timing monitor does (`pauseWhileHidden(monitor, { offscreen: true })`). Chromium and Firefox do not slow these timers, thus there DriftLag records no samples while the frame is off the screen. MacrotaskLag does not pause: it starts its timeout in a message task, where WebKit does not slow the timeout.
- **`createBrowserDeps()` gives `frameViewport` also without animation frames.** DriftLag uses it now. The frame viewport makes its `IntersectionObserver` only at the first subscription.

## 0.2.1

### Fixed

- **Prerendered pages.** A prerender that the user did not see sent a `lag.page_view.start` event, and at its unload a `lag.page_view` span. The page view of a prerendered page now starts at the activation, as its vitals do: the start event and the span come at the activation. The worker gets the identity of the span at that time too.
- **Observer monitors after a restart.** After `stop()` and `start()`, `LongAnimationFrameMonitor`, `EventTimingMonitor` and `LayoutShiftMonitor` reported each earlier entry again, because the new observer asked for the buffer of the browser. The histograms counted these entries two times. Now only an observer before the first entries asks for the buffer, as in `BrowserReportMonitor`. `stop()` keeps the INP and the CLS. The monitors do not get the entries during a stop.
- **MemoryMonitor after a restart.** A `stop()` and a `start()` during a sample of `measureUserAgentSpecificMemory()` gave that sample to the new run, and the new run took no first sample of its own. Now the monitor drops the sample of the earlier run. When it ends, the new run takes its first sample at once. The samples still do not overlap.
- **ComputePressureMonitor with a source that throws.** When `observe()` threw an error for one source at once, the monitor did not observe the other sources. It also logged "PressureObserver not available in this browser." Now it logs the warning of that source and observes the other sources.
- **The hang journal reader.** When the take or the report of one record failed, the reader stopped: it did not report the other abandoned hangs, and it did not remove the old marks. Now it logs "Could not take a record of the hang journal." with the page ID and continues.

### Changed

- **TimerThrottleDetector: a block is not throttling.** With `MessageChannel`, each sample also posts a message task as a control. A block of the main thread delays the timer and the message task. Throttling delays only the timer. Thus a sample counts as throttled only when its timer waits more than the threshold longer than its message task. The report of a round has the new field `blockedSamples`. `setupAllMonitors()` gives the control. Without `MessageChannel`, the detector operates as before. The metric `lag_timer_calibrations` does not change.
- **FrameTimingMonitor: a pause while its frame is off the screen.** In an iframe off the screen, `visibilityState` stays `visible`, but the browser stops or slows the animation frames (experiment E9). Then the monitor recorded long frame gaps that were not lag. Now `createBrowserDeps()` gives `frameViewport` to a document in a frame: an `IntersectionObserver` on its `documentElement`. The frame-timing monitor of `setupAllMonitors()` pauses while the frame is off the screen. The new parts of the API are `pauseWhileHidden(monitor, { offscreen: true })`, the option `viewport` of `createMeasurementConditions()`, `createFrameViewport()` and `ViewportDeps`.

## 0.2.0

### New

- **The add-on `@mark1russell7/lag/async-context`.** It finds the long callbacks: the callbacks of 50 ms or more, with the hook of [async-browser-context](https://www.npmjs.com/package/async-browser-context) 0.2.2 or later (an optional peer dependency). Each long callback gives the name of the function, its source (for example `setTimeout` or `addEventListener:click`), a closed source kind and the operation. The add-on records the histogram `lag_long_callback_duration_histogram`, the event `lag.long_callback` and the span `lag.long_callback`. Thus Firefox and Safari also get an attribution of the lag, and Chromium gets the function names back when async-browser-context wraps the callbacks. Refer to the page [long callbacks](https://mark1russell7.github.io/lag/docs/monitors/long-callbacks).
- **`AllMonitorHandles.add(factory)`.** It registers a monitor that the application adds, with the dependencies of the setup: the page-view context, the spans and the stop.

### Fixed

- **GCSignalDetector.** When `onGC` stopped and started the detector, the detector armed two canaries. After that, each garbage collection counted two times. The detector now arms a canary only when no canary is in flight.

### Tests

- The mutation score of the package is 98.1% (it was 95.9%). The tests examine 1165 cases.

## 0.1.0

The first version on npm.
