---
"@mark1russell7/lag": minor
---

The 45 metrics follow the naming rules of OpenTelemetry. This is a breaking change for each query, dashboard and alert that reads an old name. Before 1.0.0, a breaking change raises MINOR.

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
