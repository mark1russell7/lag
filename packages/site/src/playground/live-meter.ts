import type { Attributes, Counter, Histogram, Meter } from "../adapters/lag-core";
import { RingBuffer } from "./ring-buffer";

export type InstrumentKind = "histogram" | "counter";

export type MeterSample = {
    /** The clock time of the sample, in ms. */
    t : number;
    value : number;
    attributes? : Readonly<Attributes>;
};

export type InstrumentReading = {
    name : string;
    kind : InstrumentKind;
    unit : string;
    /** The number of values since the meter started. */
    count : number;
    /** The sum of the values since the meter started (for a counter, its value). */
    total : number;
    /** The newest samples, oldest first. */
    samples : readonly MeterSample[];
    /** The sum of the values since the meter started, for each attribute value, with the key `name=value` (for example `outcome=dropped`). */
    totalsByAttribute : Readonly<Record<string, number>>;
};

/**
 * The unit that the playground shows for an instrument. The package gives a
 * duration in seconds (the unit `s`). The playground shows milliseconds,
 * and `LiveMeter` converts the values.
 */
export function displayUnit(unit : string) : string {
    return unit === "s" ? "ms" : unit;
}

/** The value of a record in the unit of `displayUnit`. */
function displayValue(unit : string, value : number) : number {
    return unit === "s" ? Number((value * 1000).toPrecision(12)) : value;
}

class Instrument {
    readonly name : string;
    readonly kind : InstrumentKind;
    readonly unit : string;
    readonly buffer : RingBuffer<MeterSample>;
    count = 0;
    total = 0;
    readonly totals = new Map<string, number>();

    constructor(name : string, kind : InstrumentKind, unit : string, capacity : number) {
        this.name = name;
        this.kind = kind;
        this.unit = unit;
        this.buffer = new RingBuffer(capacity);
    }

    add(sample : MeterSample) : void {
        this.buffer.push(sample);
        this.count++;
        this.total += sample.value;
        for (const [name, value] of Object.entries(sample.attributes ?? {})) {
            const key = `${name}=${String(value)}`;
            this.totals.set(key, (this.totals.get(key) ?? 0) + sample.value);
        }
    }
}

export type LiveMeterOptions = {
    /** The clock for sample times, in ms. */
    now : () => number;
    /** The number of samples to keep for each instrument. */
    capacity? : number;
};

/**
 * A `Meter` that keeps the recent values in the page, so the playground can
 * show them. Each instrument keeps its newest samples in a ring buffer.
 */
export class LiveMeter implements Meter {
    private readonly options : LiveMeterOptions;
    private readonly instruments = new Map<string, Instrument>();
    private readonly capacity : number;

    constructor(options : LiveMeterOptions) {
        this.options = options;
        this.capacity = options.capacity ?? 4096;
    }

    createHistogram<A extends Attributes = Attributes>(name : string, options : { unit : string }) : Histogram<A> {
        const instrument = this.instrument(name, "histogram", displayUnit(options.unit));
        return { record : (value, attributes) => instrument.add(this.sample(displayValue(options.unit, value), attributes)) };
    }

    createCounter<A extends Attributes = Attributes>(name : string, options : { unit : string }) : Counter<A> {
        const instrument = this.instrument(name, "counter", options.unit);
        return { add : (value, attributes) => instrument.add(this.sample(value, attributes)) };
    }

    read(name : string) : InstrumentReading | undefined {
        const instrument = this.instruments.get(name);
        if (!instrument) return undefined;
        return {
            name,
            kind : instrument.kind,
            unit : instrument.unit,
            count : instrument.count,
            total : instrument.total,
            samples : instrument.buffer.toArray(),
            totalsByAttribute : Object.fromEntries(instrument.totals),
        };
    }

    /** The samples of an instrument from the time `since` (ms) to this time. */
    samplesSince(name : string, since : number) : MeterSample[] {
        return this.instruments.get(name)?.buffer.newest(sample => sample.t >= since) ?? [];
    }

    /** The newest sample of an instrument. */
    latest(name : string) : MeterSample | undefined {
        return this.instruments.get(name)?.buffer.latest();
    }

    names() : string[] {
        return [...this.instruments.keys()].sort();
    }

    private instrument(name : string, kind : InstrumentKind, unit : string) : Instrument {
        let instrument = this.instruments.get(name);
        if (!instrument) {
            instrument = new Instrument(name, kind, unit, this.capacity);
            this.instruments.set(name, instrument);
        }
        return instrument;
    }

    private sample(value : number, attributes : Attributes | undefined) : MeterSample {
        const sample : MeterSample = { t : this.options.now(), value };
        if (attributes) sample.attributes = attributes;
        return sample;
    }
}
