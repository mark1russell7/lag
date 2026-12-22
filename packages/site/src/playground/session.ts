import type { Attributes, DemoFocus, EntrySupport, Meter, MetricNames, MonitorLogEntry, MonitorRecorder, StartedMonitors, VitalReading } from "../adapters/lag-core";
import type { LoadActionId, ProfileId, ProfileRun } from "../adapters/lag-load";
import { downsampleMax, percentile, sortedValues } from "../lib/stats";
import { loadLabel } from "./catalog";
import { LiveMeter } from "./live-meter";
import { buildTimelineModel, EMPTY_TIMELINE, type LoadRun, type TimelineConfig, type TimelineModel } from "./timeline/model";
import { SessionRecorder } from "./timeline/recorder";

/**
 * - `full`: the playground. It starts every monitor and a worker, with the timeline and the load actions, and a time window of 30 s.
 * - `home`: the instrument of the home page, as `full`, with a time window of 10 s and 4 snapshots each second.
 * - `demo:<monitor>`: the monitor of a live demo in the documentation (refer to `DemoFocus`), with the load actions.
 */
export type SessionKind = "full" | "home" | `demo:${DemoFocus}`;

/** The monitors to start. The browser runtime uses `setupAllMonitors`, and a test gives a fake. */
export type MonitorRuntime = {
    readonly metrics : MetricNames;
    /** The names and the thresholds of the timeline. Without them, the session makes no timeline. */
    readonly timeline? : TimelineConfig;
    start(meter : Meter, onLog : (entry : MonitorLogEntry) => void, recorder : MonitorRecorder) : StartedMonitors;
};

/** The synthetic load. The browser runtime uses `@lag/load`, and a test gives a fake. */
export type LoadRunner = {
    run(id : LoadActionId) : Promise<void>;
    runProfile(id : ProfileId, durationMs : number, signal : AbortSignal) : Promise<ProfileRun>;
};

export type SessionScheduler = {
    /** The clock, in ms. */
    now() : number;
    /**
     * The Unix time (ms) of the time 0 of the clock, for example
     * `performance.timeOrigin`. The events and the spans of the monitors
     * have Unix times. The default is 0: the clock gives Unix times.
     */
    readonly timeOrigin? : number;
    setInterval(callback : () => void, ms : number) : unknown;
    clearInterval(handle : unknown) : void;
};

export type SessionStatus = "idle" | "running" | "stopped" | "failed";

export type SeriesPoint = {
    /** Seconds since the session started. */
    t : number;
    value : number;
};

export type LiveSeries = {
    points : readonly SeriesPoint[];
    /** The number of values in the time window. */
    count : number;
    latest : number | undefined;
    p95 : number | undefined;
    max : number | undefined;
};

/** One value of a watched instrument, with its attributes. */
export type RecentSample = {
    /** Seconds since the session started. */
    t : number;
    value : number;
    attributes : Readonly<Attributes> | undefined;
};

/** The values of one instrument that the session watches (`PlaygroundSessionOptions.watch`). */
export type WatchedInstrument = {
    /** The values in the time window. */
    series : LiveSeries;
    /** The number of values since the session started. */
    count : number;
    /** The sum of the values since the session started. For a counter, it is the value of the counter. */
    total : number;
    /** The sum for each attribute value, with the key `name=value` (refer to `InstrumentReading`). */
    totalsByAttribute : Readonly<Record<string, number>>;
    /** The newest values, newest first. */
    recent : readonly RecentSample[];
};

export type ActiveLoad =
    | { kind : "action"; id : LoadActionId; startedAt : number }
    | { kind : "profile"; id : ProfileId; startedAt : number; durationMs : number };

export type LoadRecord = {
    kind : "action" | "profile";
    id : string;
    /** Seconds since the session started. */
    startedAt : number;
    durationMs : number;
    aborted : boolean;
};

export type LogRecord = {
    /** Seconds since the session started. */
    t : number;
    level : string;
    message : string;
};

export type LifecycleTransition = {
    from : string;
    to : string;
    trigger : string;
};

/** What the playground shows. A new object for each update, so React can compare it. */
export type PlaygroundSnapshot = {
    status : SessionStatus;
    error : string | undefined;
    elapsedSeconds : number;
    windowSeconds : number;
    series : {
        drift : LiveSeries;
        workerBlock : LiveSeries;
        frameDelta : LiveSeries;
        eventDuration : LiveSeries;
    };
    gcEvents : number;
    lifecycleTransitions : number;
    lifecycleState : string | undefined;
    lastTransition : LifecycleTransition | undefined;
    workerRunning : boolean;
    /** The time (ms) that the active load started, from the session clock. */
    activeLoad : ActiveLoad | undefined;
    history : readonly LoadRecord[];
    log : readonly LogRecord[];
    /** The data of the session timeline, from the start of the session to this time. */
    timeline : TimelineModel;
    /** The values of each watched instrument, by its name. */
    watched : Readonly<Record<string, WatchedInstrument>>;
};

export type PlaygroundSessionOptions = {
    runtime : MonitorRuntime;
    loads? : LoadRunner;
    scheduler : SessionScheduler;
    /** How often the session makes a snapshot. The default is 500 ms (2 updates each second). */
    snapshotIntervalMs? : number;
    /** The time window of the series. The default is 30 s. */
    windowMs? : number;
    /** The maximum number of points in a series. */
    maxPoints? : number;
    meterCapacity? : number;
    /** The names of the instruments whose values the snapshot gives in `watched`, for example for a live demo. */
    watch? : readonly string[];
};

const HISTORY_LIMIT = 12;
/** The number of recent values of a watched instrument. */
const RECENT_LIMIT = 8;
const LOG_LIMIT = 50;
/** The timeline keeps the newest loads. */
const LOAD_RUN_LIMIT = 500;

const NO_SUPPORT : EntrySupport = { longAnimationFrame : false, eventTiming : false, layoutShift : false };

const EMPTY_SERIES : LiveSeries = { points : [], count : 0, latest : undefined, p95 : undefined, max : undefined };

function toText(value : unknown) : string {
    return value === undefined || value === null ? "" : String(value);
}

/**
 * A live demo session. It owns a `LiveMeter`, the monitors (through the
 * runtime) and their worker. It has no React code: components subscribe to
 * snapshots and render them.
 */
export class PlaygroundSession {
    private readonly options : PlaygroundSessionOptions;
    private readonly listeners = new Set<() => void>();
    private readonly snapshotIntervalMs : number;
    private readonly windowMs : number;
    private readonly maxPoints : number;
    private status : SessionStatus = "idle";
    private error : string | undefined;
    private meter : LiveMeter | undefined;
    private started : StartedMonitors | undefined;
    private recorder : SessionRecorder | undefined;
    private timer : unknown;
    private startedAt = 0;
    private stoppedAt : number | undefined;
    private support : EntrySupport = NO_SUPPORT;
    private loadRuns : LoadRun[] = [];
    /** The last values that the monitors gave. They stay after the stop. */
    private lastVitals : readonly VitalReading[] = [];
    private lastLifecycleState : string | undefined;
    private activeLoad : ActiveLoad | undefined;
    private profileAbort : AbortController | undefined;
    private history : LoadRecord[] = [];
    private log : LogRecord[] = [];
    private snapshot : PlaygroundSnapshot;

    constructor(options : PlaygroundSessionOptions) {
        this.options = options;
        this.snapshotIntervalMs = options.snapshotIntervalMs ?? 500;
        this.windowMs = options.windowMs ?? 30_000;
        this.maxPoints = options.maxPoints ?? 300;
        this.snapshot = this.buildSnapshot();
    }

    /** This function is for `useSyncExternalStore`. It gives the function that removes the listener. */
    readonly subscribe = (listener : () => void) : (() => void) => {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    };

    /** For `useSyncExternalStore`. The same object until the next update. */
    readonly getSnapshot = () : PlaygroundSnapshot => this.snapshot;

    /** The meter of the current run. */
    get liveMeter() : LiveMeter | undefined {
        return this.meter;
    }

    get canRunLoad() : boolean {
        return this.status === "running" && this.options.loads !== undefined && this.activeLoad === undefined;
    }

    start() : void {
        if (this.status === "running") return;
        const { scheduler, runtime } = this.options;
        const meter = new LiveMeter({ now : () => scheduler.now(), ...(this.options.meterCapacity ? { capacity : this.options.meterCapacity } : {}) });
        const recorder = new SessionRecorder({ origin : scheduler.timeOrigin ?? 0, now : () => scheduler.now() });
        this.meter = meter;
        this.recorder = recorder;
        this.startedAt = scheduler.now();
        this.stoppedAt = undefined;
        this.history = [];
        this.loadRuns = [];
        this.lastVitals = [];
        this.lastLifecycleState = undefined;
        this.log = [];
        this.error = undefined;
        try {
            this.started = runtime.start(meter, (entry) => this.addLog(entry), recorder);
            this.support = this.started.support ?? NO_SUPPORT;
        } catch (error) {
            this.status = "failed";
            this.error = error instanceof Error ? error.message : String(error);
            this.publish();
            return;
        }
        this.status = "running";
        this.timer = scheduler.setInterval(() => this.tick(), this.snapshotIntervalMs);
        this.publish();
    }

    /** This method stops the monitors (`stop()` on the handles) and the worker. */
    stop() : void {
        if (this.status !== "running") return;
        this.options.scheduler.clearInterval(this.timer);
        this.timer = undefined;
        this.profileAbort?.abort();
        const started = this.started;
        this.started = undefined;
        this.stoppedAt = this.options.scheduler.now();
        try {
            started?.handles.stop();
        } finally {
            started?.worker?.terminate();
        }
        this.status = "stopped";
        this.publish();
    }

    /** This method stops the session and removes all listeners. */
    dispose() : void {
        this.stop();
        this.listeners.clear();
    }

    /** This method starts one load action. The session ignores it when the session is stopped or a load is active. */
    async runLoad(id : LoadActionId) : Promise<void> {
        const loads = this.options.loads;
        if (!loads || !this.canRunLoad) return;
        const startedAt = this.options.scheduler.now();
        this.activeLoad = { kind : "action", id, startedAt };
        this.publish();
        try {
            await loads.run(id);
        } finally {
            this.finishLoad("action", id, startedAt, false);
        }
    }

    /** This method starts a workload profile. `stopProfile()` stops it before its end. */
    async runProfile(id : ProfileId, durationMs = 10_000) : Promise<ProfileRun | undefined> {
        const loads = this.options.loads;
        if (!loads || !this.canRunLoad) return undefined;
        const startedAt = this.options.scheduler.now();
        const abort = new AbortController();
        this.profileAbort = abort;
        this.activeLoad = { kind : "profile", id, startedAt, durationMs };
        this.publish();
        let aborted = false;
        try {
            const run = await loads.runProfile(id, durationMs, abort.signal);
            aborted = run.aborted;
            return run;
        } finally {
            if (this.profileAbort === abort) this.profileAbort = undefined;
            this.finishLoad("profile", id, startedAt, aborted || abort.signal.aborted);
        }
    }

    stopProfile() : void {
        this.profileAbort?.abort();
    }

    private finishLoad(kind : LoadRecord["kind"], id : string, startedAt : number, aborted : boolean) : void {
        const now = this.options.scheduler.now();
        this.activeLoad = undefined;
        this.history = [
            { kind, id, startedAt : (startedAt - this.startedAt) / 1000, durationMs : now - startedAt, aborted },
            ...this.history,
        ].slice(0, HISTORY_LIMIT);
        this.loadRuns = [...this.loadRuns, { label : loadLabel(kind, id), start : startedAt, end : now, aborted }].slice(-LOAD_RUN_LIMIT);
        this.publish();
    }

    private addLog(entry : MonitorLogEntry) : void {
        const t = (this.options.scheduler.now() - this.startedAt) / 1000;
        this.log = [{ t, level : entry.level, message : entry.message }, ...this.log].slice(0, LOG_LIMIT);
    }

    private tick() : void {
        this.publish();
    }

    private publish() : void {
        this.snapshot = this.buildSnapshot();
        for (const listener of [...this.listeners]) listener();
    }

    private series(name : string, now : number) : LiveSeries {
        const meter = this.meter;
        if (!meter) return EMPTY_SERIES;
        const samples = meter.samplesSince(name, now - this.windowMs);
        if (samples.length === 0) return EMPTY_SERIES;
        const sorted = sortedValues(samples.map(sample => sample.value));
        const points = samples.map(sample => ({ t : (sample.t - this.startedAt) / 1000, value : sample.value }));
        return {
            points : downsampleMax(points, this.maxPoints),
            count : samples.length,
            latest : samples[samples.length - 1]?.value,
            p95 : percentile(sorted, 95),
            max : sorted[sorted.length - 1],
        };
    }

    private buildSnapshot() : PlaygroundSnapshot {
        const now = this.options.scheduler.now();
        const { metrics } = this.options.runtime;
        const meter = this.meter;
        const transition = meter?.latest(metrics.lifecycleTransitions)?.attributes;
        return {
            status : this.status,
            error : this.error,
            elapsedSeconds : this.status === "idle" ? 0 : (now - this.startedAt) / 1000,
            windowSeconds : this.windowMs / 1000,
            series : {
                drift : this.series(metrics.driftLag, now),
                workerBlock : this.series(metrics.workerMainBlock, now),
                frameDelta : this.series(metrics.frameDelta, now),
                eventDuration : this.series(metrics.eventDuration, now),
            },
            gcEvents : meter?.read(metrics.gcEvents)?.total ?? 0,
            lifecycleTransitions : meter?.read(metrics.lifecycleTransitions)?.total ?? 0,
            lifecycleState : this.started?.lifecycleState(),
            lastTransition : transition
                ? { from : toText(transition["from"]), to : toText(transition["to"]), trigger : toText(transition["trigger"]) }
                : undefined,
            workerRunning : this.started?.worker !== undefined,
            activeLoad : this.activeLoad,
            history : this.history,
            log : this.log,
            timeline : this.timeline(now),
            watched : this.watched(now),
        };
    }

    private watched(now : number) : Record<string, WatchedInstrument> {
        const watched : Record<string, WatchedInstrument> = {};
        for (const name of this.options.watch ?? []) {
            const reading = this.meter?.read(name);
            watched[name] = {
                series : this.series(name, now),
                count : reading?.count ?? 0,
                total : reading?.total ?? 0,
                totalsByAttribute : reading?.totalsByAttribute ?? {},
                recent : (reading?.samples ?? []).slice(-RECENT_LIMIT).reverse().map(sample => ({
                    t : (sample.t - this.startedAt) / 1000,
                    value : sample.value,
                    attributes : sample.attributes,
                })),
            };
        }
        return watched;
    }

    private timeline(now : number) : TimelineModel {
        const { meter, recorder } = this;
        const config = this.options.runtime.timeline;
        if (!meter || !recorder || !config || this.status === "idle" || this.status === "failed") return EMPTY_TIMELINE;
        const { metrics } = this.options.runtime;
        const active = this.activeLoad;
        if (this.started) {
            this.lastVitals = this.started.vitals?.() ?? [];
            this.lastLifecycleState = this.started.lifecycleState();
        }
        return buildTimelineModel({
            startedAt : this.startedAt,
            now : this.stoppedAt ?? now,
            running : this.status === "running",
            config,
            drift : meter.read(metrics.driftLag)?.samples ?? [],
            macrotask : meter.read(metrics.macrotaskLag)?.samples ?? [],
            recorded : recorder.contents(),
            vitals : this.lastVitals,
            loads : active
                ? [...this.loadRuns, { label : loadLabel(active.kind, active.id), start : active.startedAt, end : undefined, aborted : false }]
                : this.loadRuns,
            lifecycleState : this.lastLifecycleState,
            support : this.support,
        });
    }
}
