import type { TimerStall } from "./timer-watch.js";

/**
 * This module tells if the chain of 5 ms timers of a page sat on the grid of 1 s of WebKit.
 * Late in a long session, Safari can hold a visible page with focus on that grid (issue #161). Then no window ends in
 * the load of `drift-load.test.ts`, and the test fails with this cause in its message. The CI job starts that file
 * first, in a new session.
 */

/** The step of the grid of WebKit, in milliseconds. */
const GRID_MS = 1_000;

/** A gap is on the grid when it is this near to a multiple of the grid. The tasks of the load are 30 ms or shorter. */
const GRID_TOLERANCE_MS = 50;

/** The chain of a page on the grid has at least this number of gaps on the grid. */
const MIN_GAPS_ON_GRID = 3;

/** A chain on the grid has at most this number of other gaps: the way in, and the part step at the stop. */
const MAX_GAPS_OFF_GRID = 2;

/** This function tells if a gap is near to a multiple of the grid. */
function onGrid(gapMs : number) : boolean {
    return gapMs >= GRID_MS - GRID_TOLERANCE_MS && Math.abs(gapMs - Math.round(gapMs / GRID_MS) * GRID_MS) <= GRID_TOLERANCE_MS;
}

/**
 * This function tells if the gaps of a chain sit on the grid.
 * A monitor that blocks the thread makes gaps off the grid, so its chain does not pass.
 * A monitor that blocks for a multiple of 1 s, or for only two gaps, does pass: this check cannot see it.
 */
export function chainOnGrid(stalls : readonly TimerStall[]) : boolean {
    const gaps = stalls.map(stall => stall.end - stall.start);
    const on = gaps.filter(onGrid).length;
    return on >= MIN_GAPS_ON_GRID && gaps.length - on <= MAX_GAPS_OFF_GRID;
}
