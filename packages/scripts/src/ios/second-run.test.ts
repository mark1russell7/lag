import { describe, expect, it } from "vitest";
import { RESTART_MS, testIos, type TestHost, type TestRun } from "./second-run.js";

const PASSED : TestRun = { status : 0, output : "" };
const LOST : TestRun = { status : 1, output : "\u001b[31mWebDriverError: invalid session id\u001b[39m\n Test Files  3 passed (9)\n" };
const LOST_AND_FAILED : TestRun = { status : 1, output : "invalid session id\n FAIL  src/drift.test.ts > drift\n" };

/** This function gives a runner that gives these runs one after another, and records each operation. */
function fakeHost(runs : TestRun[], udid? : string) : { host : TestHost; events : string[] } {
    const events : string[] = [];
    return {
        events,
        host : {
            runTests : async () => {
                events.push("tests");
                const run = runs.shift();
                if (!run) throw new Error("The script operates the tests too many times.");
                return run;
            },
            tryCommand : (...command) => { events.push(command.join(" ")); },
            wait : async (ms) => { events.push(`wait ${ms}`); },
            print : (line) => { if (line.startsWith("::")) events.push(line.slice(0, line.indexOf("::", 2))); },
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
            "::warning title=iOS tests: second run",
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
