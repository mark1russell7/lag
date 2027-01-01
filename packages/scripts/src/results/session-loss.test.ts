import { describe, expect, it } from "vitest";
import { OPEN_FAILURE_OUTPUT } from "./session-loss-fixtures.js";
import { LOSS_RUNS, OPEN_RUNS, sessionFault, sessionLossRetry, sessionOpened } from "./session-loss.js";

describe("sessionLossRetry", () => {
    it("operates the tests a second time after a lost session without a failed test, also with the colors of Vitest", () => {
        const output = "\u001b[31mError: Browser connection was closed while running tests\u001b[39m\nWebDriverError: invalid session id\n Test Files  3 passed (9)\n";

        expect(sessionLossRetry(output)).toEqual({
            retry : true,
            fault : "lost",
            maxRuns : LOSS_RUNS,
            reason : "Safari in the iOS Simulator closed its WebDriver session (Browser connection was closed while running tests;invalid session id), and no test failed. Thus the tests operate a second time.",
        });
    });

    it("does not operate the tests again when a test also failed", () => {
        expect(sessionLossRetry("invalid session id\n FAIL  src/drift.test.ts > drift\n").retry).toBe(false);
        expect(sessionLossRetry("invalid session id\n      Tests  2 failed | 40 passed (42)\n").retry).toBe(false);
    });

    it("does not operate the tests again for another failure", () => {
        expect(sessionLossRetry("Error: Cannot find module 'vitest'\n").retry).toBe(false);
    });
});

describe("sessionOpened", () => {
    it("is true for a run that passed, a lost session, and a failure with a test that operated", () => {
        expect(sessionOpened(0, "")).toBe(true);
        expect(sessionOpened(1, "invalid session id")).toBe(true);
        expect(sessionOpened(1, " FAIL  src/a.test.ts > a")).toBe(true);
        // All the tests passed, and an error outside a test failed the run
        expect(sessionOpened(1, "      Tests  35 passed (35)\n     Errors  1 error")).toBe(true);
    });

    it("is false for an open failure and for a failure with no test", () => {
        expect(sessionOpened(1, OPEN_FAILURE_OUTPUT)).toBe(false);
        expect(sessionOpened(1, "Error: Cannot find module 'vitest'")).toBe(false);
        expect(sessionOpened(1, "      Tests  no tests\n     Errors  1 error")).toBe(false);
    });
});

describe("an open failure", () => {
    it("operates the tests again after the real log of a session that did not open, with more runs than a lost session", () => {
        const decision = sessionLossRetry(OPEN_FAILURE_OUTPUT);
        expect(decision.retry).toBe(true);
        expect(decision.fault).toBe("open");
        expect(decision.maxRuns).toBe(OPEN_RUNS);
        expect(decision.maxRuns).toBeGreaterThan(LOSS_RUNS);
        expect(decision.reason).toContain("did not open a WebDriver session (Could not create a session;session timed out while connecting to a Safari instance;waiting for its RWIApplication to appear)");
    });

    it("does not operate the tests again when a test also failed", () => {
        expect(sessionLossRetry(`${OPEN_FAILURE_OUTPUT}\n FAIL  src/drift.test.ts > drift\n`).retry).toBe(false);
    });

    it("names the open failure before a lost session, and none for another failure", () => {
        expect(sessionFault(`invalid session id\n${OPEN_FAILURE_OUTPUT}`)).toBe("open");
        expect(sessionFault("invalid session id")).toBe("lost");
        expect(sessionFault("Error: Cannot find module 'vitest'")).toBe("none");
    });
});
