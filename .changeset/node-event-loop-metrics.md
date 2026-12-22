---
"@mark1russell7/lag": patch
---

**The blocks of the event loop of Node.js as OpenTelemetry metrics.** The new function `recordEventLoop(meter, options?)` of the entry `@mark1russell7/lag/node` records each block as it occurs.
- The counter `lag.event_loop.blocks` counts the blocks. The histogram `lag.event_loop.block.duration` gets the duration of each block, in seconds, with the new bucket boundaries `HISTOGRAM_BOUNDARIES.seconds`.
- The two names follow the naming rules of OpenTelemetry: dots between the parts, and no kind and no unit in the name. The old names keep their form, and a test refuses a new name of the old form.
- The metrics have no attributes. Thus each service has one series of each.
- The semantic conventions have no name for a block. Their metrics of the event loop (`nodejs.eventloop.delay.*`, `nodejs.eventloop.utilization`, `nodejs.eventloop.time`) come from the runtime instrumentation of Node.js.
- The new types are `EventLoopMetrics`, `EventLoopMetricsOptions` and `EventLoopMetricsDeps`.
