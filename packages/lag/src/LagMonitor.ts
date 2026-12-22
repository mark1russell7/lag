import type { ClearIntervalFn, ClearTimeoutFn, Clock, Logger, SetIntervalFn, SetTimeoutFn } from "./types.js";

/**
 * The mark of a value that does not come from a normal measurement. The value `throttled-step` comes from one long step
 * of throttled timers. A block and one timer that wakes off the grid give the same steps, so this value can be false.
 */
export type LagValueSource = "throttled-step";

export type LagMonitorConstructor<T extends LagMonitor = LagMonitor> = new (
    ...args : ConstructorParameters<typeof LagMonitor>
) => T;

/**
 * The base class of the timer-driven lag monitors.
 *
 * Each subclass starts itself at the end of its *own* constructor. The base
 * constructor must not start the monitor. With ES2022 class fields, a
 * subclass initializes its fields after `super()`. Thus, the field
 * initializers replace the state that `start()` set, for example the timer
 * handle that `stop()` must clear.
 */
export abstract class LagMonitor {
    public readonly expectedElapsedTimeMs : number;
    public readonly report : (value : number, source? : LagValueSource) => void;
    protected readonly logger : Logger;
    protected readonly setIntervalFn : SetIntervalFn;
    protected readonly clearIntervalFn : ClearIntervalFn;
    protected readonly setTimeoutFn : SetTimeoutFn;
    protected readonly clearTimeoutFn : ClearTimeoutFn;
    protected readonly clock : Clock;
    abstract start() : void;
    abstract stop() : void;
    constructor(
        expectedElapsedTimeMs : number,
        report : (value : number, source? : LagValueSource) => void,

        logger : Logger,
        setIntervalFn : SetIntervalFn,
        clearIntervalFn : ClearIntervalFn,
        setTimeoutFn : SetTimeoutFn,
        clearTimeoutFn : ClearTimeoutFn,
        clock : Clock,
    ) {
        this.expectedElapsedTimeMs = expectedElapsedTimeMs;
        this.report = report;
        this.logger = logger;
        this.setIntervalFn = setIntervalFn;
        this.clearIntervalFn = clearIntervalFn;
        this.setTimeoutFn = setTimeoutFn;
        this.clearTimeoutFn = clearTimeoutFn;
        this.clock = clock;
    }
}
