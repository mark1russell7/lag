import { describe, expect, it } from "vitest";
import { OPEN_FAILURE_OUTPUT } from "../results/session-loss-fixtures.js";
import { RESTART_MS, testIos, type TestHost, type TestRun } from "./second-run.js";

const PASSED : TestRun = { status : 0, output : "" };
const LOST : TestRun = { status : 1, output : "\u001b[31mWebDriverError: invalid session id\u001b[39m\n Test Files  3 passed (9)\n" };
const LOST_AND_FAILED : TestRun = { status : 1, output : "invalid session id\n FAIL  src/drift.test.ts > drift\n" };

/** This function gives a runner that gives these runs one after another, and records each operation. */
function fakeHost(runs : TestRun[], udid? : string) : { host : TestHost; events : string[]; lines : string[] } {
    const events : string[] = [];
    const lines : string[] = [];
    return {
        events,
        lines,
        host : {
            runTests : async () => {
                events.push("tests");
                const run = runs.shift();
                if (!run) throw new Error("The script operates the tests too many times.");
                return run;
            },
            tryCommand : (...command) => { events.push(command.join(" ")); },
            wait : async (ms) => { events.push(`wait ${ms}`); },
            print : (line) => { lines.push(line); if (line.startsWith("::")) events.push(line.slice(0, line.indexOf("::", 2))); },
            summarize : () => { events.push("summary"); },
            udid,
        },
    };
}

describe("testIos", () => {
    it("operates the tests one time when they pass", async () => {
        const { host, events } = fakeHost([PASSED]);
        await expect(testIos(host)).resolves.toBe(0);
        expect(events).toEqual(["tests"]);
    });

    it("operates the tests a second time after a lost session, with a new safaridriver and a new Safari", async () => {
        const { host, events } = fakeHost([LOST, PASSED], "PHONE");
        await expect(testIos(host)).resolves.toBe(0);
        expect(events).toEqual([
            "tests",
            "::warning title=iOS tests: run 2",
            "summary",
            "pkill -x safaridriver",
            "xcrun simctl terminate PHONE com.apple.mobilesafari",
            `wait ${RESTART_MS}`,
            "tests",
        ]);
    });

    it("stops the Safari of the booted simulator when no UDID is known", async () => {
        const { host, events } = fakeHost([LOST, PASSED]);
        await testIos(host);
        expect(events).toContain("xcrun simctl terminate booted com.apple.mobilesafari");
    });

    it("gives the exit code of the second run, and gives no third run", async () => {
        const { host } = fakeHost([LOST, { ...LOST, status : 7 }]);
        await expect(testIos(host)).resolves.toBe(7);
    });

    it("ends at once when a test also failed", async () => {
        const { host, events } = fakeHost([LOST_AND_FAILED]);
        await expect(testIos(host)).resolves.toBe(1);
        expect(events).toEqual(["tests", "::error title=iOS tests"]);
    });

    it("ends at once after another failure, with its exit code", async () => {
        const { host, events } = fakeHost([{ status : 3, output : "Error: Cannot find module 'vitest'" }]);
        await expect(testIos(host)).resolves.toBe(3);
        expect(events.filter(event => event === "tests")).toHaveLength(1);
    });
});

const NOT_OPENED : TestRun = { status : 1, output : OPEN_FAILURE_OUTPUT };
const NOT_OPENED_AND_FAILED : TestRun = { status : 1, output : `${OPEN_FAILURE_OUTPUT}\n FAIL  src/a.test.ts > a\n` };
const OTHER : TestRun = { status : 1, output : "Error: Cannot find module 'vitest'\n" };
const FAILED : TestRun = { status : 1, output : "\u001b[31m FAIL \u001b[39m src/a.test.ts > a\n      Tests  1 failed | 34 passed (35)\n" };

describe("the runs after a fault of the session", () => {
    const scenarios : ReadonlyArray<readonly [name : string, runs : readonly TestRun[], expectedRuns : number, status : number, opened : "yes" | "no"]> = [
        ["a pass at the first run", [PASSED], 1, 0, "yes"],
        ["an open failure, then a pass", [NOT_OPENED, PASSED], 2, 0, "yes"],
        ["two open failures, then a pass", [NOT_OPENED, NOT_OPENED, PASSED], 3, 0, "yes"],
        ["an open failure in each of the three runs", [NOT_OPENED, NOT_OPENED, NOT_OPENED], 3, 1, "no"],
        ["an open failure, then a failed test", [NOT_OPENED, LOST_AND_FAILED], 2, 1, "yes"],
        ["a lost session, then a pass", [LOST, PASSED], 2, 0, "yes"],
        ["a lost session in each run", [LOST, LOST], 2, 1, "yes"],
        ["a lost session with a failed test", [LOST_AND_FAILED, PASSED], 1, 1, "yes"],
        ["an open failure with a failed test", [NOT_OPENED_AND_FAILED, PASSED], 1, 1, "no"],
        ["a failure before Safari starts", [OTHER, PASSED], 1, 1, "no"],
        ["a failed test", [FAILED, PASSED], 1, 1, "yes"],
    ];
    for (const [name, runs, expectedRuns, status, opened] of scenarios) {
        it(`gives ${expectedRuns} runs for ${name}, and tells it in the last line`, async () => {
            const { host, events, lines } = fakeHost([...runs]);
            await expect(testIos(host)).resolves.toBe(status);
            expect(events.filter(event => event === "tests")).toHaveLength(expectedRuns);
            expect(lines.at(-1)).toBe(`iOS session: runs=${expectedRuns} opened=${opened}`);
            // Each new run shows a warning and a part of the summary, and a failure at the end shows an error
            expect(events.filter(event => event.startsWith("::warning"))).toEqual(Array.from({ length : expectedRuns - 1 }, (_, index) => `::warning title=iOS tests: run ${index + 2}`));
            expect(events.filter(event => event === "summary")).toHaveLength(expectedRuns - 1);
            expect(events.filter(event => event.startsWith("::error"))).toHaveLength(status === 0 ? 0 : 1);
        });
    }
});
