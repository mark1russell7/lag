---
"@mark1russell7/lag": minor
---

**Breaking change: the 45 metrics have new names, by the [naming rules of OpenTelemetry](https://opentelemetry.io/docs/specs/semconv/general/naming/).** The rules come from the semantic conventions.

- Each name is in the namespace `lag`. Dots separate the parts of the namespace, and each part is in `snake_case`. The rule is from [naming.md](https://opentelemetry.io/docs/specs/semconv/general/naming/).
- A name has no unit and no instrument kind. Thus the suffixes `_histogram`, `_bytes` and `_ratio` go. The rule is from [metrics.md](https://opentelemetry.io/docs/specs/semconv/general/metrics/).
- A counter has a plural name and a singular unit in braces, for example `lag.stalls` with `{stall}`.
- No name is also the namespace of another name.
- **The durations are in seconds.** The unit of each duration histogram changes from `ms` to `s`, and each value is the duration in milliseconds divided by 1000. The semantic conventions use seconds for durations. The duration boundaries in `HISTOGRAM_BOUNDARIES.duration` are in seconds too, from 0 to 60.
- **The names in Prometheus and Mimir.** With `otel_metric_suffixes_enabled` false, Mimir changes each dot to an underscore, and it adds no suffix. For example, `lag.drift.delay` becomes `lag_drift_delay`. The Mimir names of 10 counters do not change.
- **No event-loop convention applies.** The semantic conventions have `nodejs.eventloop.delay.*`, but these metrics are for the Node.js runtime. The monitors of lag measure a browser page, thus they keep the namespace `lag`.
- **Move a consumer.** A dashboard, a recording rule or an alert that reads an old name gives no data. A panel of a duration must use the unit `s`, or multiply the value by 1000. The events and the spans do not change: their attributes such as `duration_ms` stay in milliseconds.

| Old name | New name | Unit | Name in Mimir |
| --- | --- | --- | --- |
| `lag_drift_histogram` | `lag.drift.delay` | `s` | `lag_drift_delay` |
| `lag_drift_unread_steps` | `lag.drift.unread_steps` | `{step}` | `lag_drift_unread_steps` |
| `lag_drift_throttle_starts` | `lag.drift.throttle_starts` | `{start}` | `lag_drift_throttle_starts` |
| `lag_drift_baseline_histogram` | `lag.drift.baseline` | `s` | `lag_drift_baseline` |
| `lag_macrotask_histogram` | `lag.macrotask.delay` | `s` | `lag_macrotask_delay` |
| `lag_samples_discarded` | `lag.discarded_samples` | `{sample}` | `lag_discarded_samples` |
| `lag_stalls` | `lag.stalls` | `{stall}` | `lag_stalls` |
| `lag_stall_duration_histogram` | `lag.stall.duration` | `s` | `lag_stall_duration` |
| `lag_worker_main_block_histogram` | `lag.worker.main_block` | `s` | `lag_worker_main_block` |
| `lag_worker_self_lag_histogram` | `lag.worker.self_lag` | `s` | `lag_worker_self_lag` |
| `lag_worker_clock_offset_histogram` | `lag.worker.clock_offset` | `s` | `lag_worker_clock_offset` |
| `lag_main_thread_hangs` | `lag.main_thread.hangs` | `{hang}` | `lag_main_thread_hangs` |
| `lag_main_thread_hang_duration_histogram` | `lag.main_thread.hang.duration` | `s` | `lag_main_thread_hang_duration` |
| `lag_loaf_blocking_histogram` | `lag.long_animation_frame.blocking_duration` | `s` | `lag_long_animation_frame_blocking_duration` |
| `lag_loaf_duration_histogram` | `lag.long_animation_frame.duration` | `s` | `lag_long_animation_frame_duration` |
| `lag_event_duration_histogram` | `lag.event_timing.duration` | `s` | `lag_event_timing_duration` |
| `lag_event_input_delay_histogram` | `lag.event_timing.input_delay` | `s` | `lag_event_timing_input_delay` |
| `lag_event_processing_histogram` | `lag.event_timing.processing_duration` | `s` | `lag_event_timing_processing_duration` |
| `lag_event_presentation_delay_histogram` | `lag.event_timing.presentation_delay` | `s` | `lag_event_timing_presentation_delay` |
| `lag_layout_shift_histogram` | `lag.layout_shift.score` | `1` | `lag_layout_shift_score` |
| `lag_web_vital_inp_histogram` | `lag.page_view.inp` | `s` | `lag_page_view_inp` |
| `lag_web_vital_cls_histogram` | `lag.page_view.cls` | `1` | `lag_page_view_cls` |
| `lag_web_vital_lcp_histogram` | `lag.page_view.lcp` | `s` | `lag_page_view_lcp` |
| `lag_web_vital_fcp_histogram` | `lag.page_view.fcp` | `s` | `lag_page_view_fcp` |
| `lag_web_vital_ttfb_histogram` | `lag.page_view.ttfb` | `s` | `lag_page_view_ttfb` |
| `lag_frame_delta_histogram` | `lag.frame.delta` | `s` | `lag_frame_delta` |
| `lag_frames` | `lag.frames` | `{frame}` | `lag_frames` |
| `lag_idle_time_remaining_histogram` | `lag.idle.time_remaining` | `s` | `lag_idle_time_remaining` |
| `lag_idle_gap_histogram` | `lag.idle.gap` | `s` | `lag_idle_gap` |
| `lag_idle_callbacks` | `lag.idle.callbacks` | `{callback}` | `lag_idle_callbacks` |
| `lag_scheduling_microtask_histogram` | `lag.scheduling.microtask.delay` | `s` | `lag_scheduling_microtask_delay` |
| `lag_scheduling_macrotask_histogram` | `lag.scheduling.macrotask.delay` | `s` | `lag_scheduling_macrotask_delay` |
| `lag_scheduling_message_channel_histogram` | `lag.scheduling.message_channel.delay` | `s` | `lag_scheduling_message_channel_delay` |
| `lag_memory_used_bytes_histogram` | `lag.memory.used` | `By` | `lag_memory_used` |
| `lag_memory_usage_ratio_histogram` | `lag.memory.utilization` | `1` | `lag_memory_utilization` |
| `lag_pressure_state_histogram` | `lag.pressure.state` | `1` | `lag_pressure_state` |
| `lag_gc_events` | `lag.gc.collections` | `{collection}` | `lag_gc_collections` |
| `lag_lifecycle_transitions` | `lag.lifecycle.transitions` | `{transition}` | `lag_lifecycle_transitions` |
| `lag_timer_calibrations` | `lag.timer.calibrations` | `{calibration}` | `lag_timer_calibrations` |
| `lag_clock_resolution_histogram` | `lag.clock.resolution` | `s` | `lag_clock_resolution` |
| `lag_clock_skew_histogram` | `lag.clock.skew` | `s` | `lag_clock_skew` |
| `lag_clock_jumps` | `lag.clock.jumps` | `{jump}` | `lag_clock_jumps` |
| `lag_browser_reports` | `lag.browser_reports` | `{report}` | `lag_browser_reports` |
| `lag_liveness_block_histogram` | `lag.liveness.block.duration` | `s` | `lag_liveness_block_duration` |
| `lag_long_callback_duration_histogram` | `lag.long_callback.duration` | `s` | `lag_long_callback_duration` |

**Tests of the names.** A test makes each instrument with the OpenTelemetry SDK, collects it, and compares each exported name and unit with a fixed table. A second test examines each name against the naming rules.
