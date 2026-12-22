import type { Clock } from "./types.js";

/**
 * This class permits no more than `limit` actions in each window of
 * `windowMs`. Use it to keep the number of events small, for example one
 * attribution event for each long frame.
 */
export class RateLimiter {
    private readonly clock : Clock;
    private readonly limit : number;
    private readonly windowMs : number;
    private windowStart = -Infinity;
    private used = 0;

    constructor(
        clock : Clock,
        limit : number,
        windowMs : number,
    ) {
        this.clock = clock;
        this.limit = limit;
        this.windowMs = windowMs;
    }

    /** True if the action is permitted at this time. A permitted action uses one unit of the limit. */
    tryAcquire() : boolean {
        const now = this.clock.now();
        if (now - this.windowStart >= this.windowMs) {
            this.windowStart = now;
            this.used = 0;
        }
        if (this.used >= this.limit) return false;
        this.used++;
        return true;
    }
}

/**
 * This function removes the query string and the fragment from a URL. They
 * can contain tokens or personal data. They also make the values unique.
 */
export function stripUrlParameters(url : string) : string {
    const end = url.search(/[?#]/);
    return end < 0 ? url : url.slice(0, end);
}
