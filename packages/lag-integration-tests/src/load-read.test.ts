import { describe, expect, it } from "vitest";
import { chainOnGrid } from "./load-read.js";
import type { TimerStall } from "./timer-watch.js";

/** This function makes the stalls of a chain from its gaps, one after the other. */
const chain = (...gaps : readonly number[]) : TimerStall[] => {
    let at = 0;
    return gaps.map(gap => {
        const stall = { start : at, end : at + gap };
        at += gap + 5;
        return stall;
    });
};

describe("chainOnGrid", () => {
    it("finds the chain of a page on the grid: a way in, steps of 1 s, and a part step at the stop", () => {
        expect(chainOnGrid(chain(377, 1_001, 999, 1_002, 1_000, 1_001, 412))).toBe(true);
    });

    it("counts a gap of some steps of the grid", () => {
        expect(chainOnGrid(chain(2_003, 1_000, 3_001))).toBe(true);
    });

    // A flip: the load cases then fail on their check of the windows, with no word of the grid
    it("does not find the grid in a healthy chain", () => {
        expect(chainOnGrid([])).toBe(false);
    });

    // A flip: a monitor that blocks the thread makes long gaps, but not on the grid
    it("does not find the grid in the gaps of a monitor that blocks", () => {
        expect(chainOnGrid(chain(1_370, 2_210, 930, 1_640, 1_180, 2_730))).toBe(false);
    });

    it("does not find the grid in gaps of the grid mixed with too many others", () => {
        expect(chainOnGrid(chain(1_000, 1_000, 1_000, 1_370, 2_210, 1_640))).toBe(false);
    });

    it("asks for at least three gaps on the grid", () => {
        expect(chainOnGrid(chain(1_000, 1_000))).toBe(false);
    });

    it("holds the tolerance at 50 ms on both sides", () => {
        expect(chainOnGrid(chain(950, 1_050, 1_000))).toBe(true);
        expect(chainOnGrid(chain(949, 1_051, 1_000))).toBe(false);
    });
});
