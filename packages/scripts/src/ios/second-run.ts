import { OPEN_RESULT_PREFIX, sessionLossRetry, sessionOpened } from "../results/session-loss.js";
import { SAFARI } from "./simulator.js";

/** The end of one run of the tests: its exit code and its output. */
export type TestRun = { status : number; output : string };

/** The operations of the runner that the iOS tests use. */
export interface TestHost {
    /** This function operates the tests one time, and shows their output during the run. */
    readonly runTests : () => Promise<TestRun>;
    /** This function starts a command and ignores its failure. */
    readonly tryCommand : (command : string, ...args : string[]) => void;
    /** This function waits for this time, in milliseconds. */
    readonly wait : (ms : number) => Promise<void>;
    /** This function writes a line to the log of the job. */
    readonly print : (line : string) => void;
    /** This function adds Markdown to the summary of the job. */
    readonly summarize : (markdown : string) => void;
    /** The UDID of the simulator. The default is the simulator that is booted. */
    readonly udid? : string | undefined;
}

/** The time that the simulator gets after the end of safaridriver and Safari. */
export const RESTART_MS = 5_000;

/**
 * This function operates the browser tests in Safari on iOS. It operates them
 * again in two cases only: Safari lost its WebDriver session, or the session
 * did not open. In the two cases, no test failed (refer to `sessionLossRetry`,
 * which also gives the largest number of runs). Each new run gets a new
 * safaridriver and a new Safari, and a warning shows the reason.
 *
 * All other failures end the step at once. A session that fails in each
 * permitted run fails the step. The last line tells the number of runs and if a
 * session opened. The weekly count (`../results/ios-count.ts`) reads that line.
 * The function gives the exit code of the last run.
 */
export async function testIos(host : TestHost) : Promise<number> {
    for (let number = 1; ; number++) {
        const run = await host.runTests();
        const { retry, reason, fault, maxRuns } = sessionLossRetry(run.output);
        if (run.status === 0 || !retry || number >= maxRuns) {
            if (run.status !== 0) {
                host.print(`::error title=iOS tests::${retry ? `The tests had ${number} runs, and the WebDriver session ${fault === "open" ? "did not open" : "was lost"} in the last run.` : reason}`);
            }
            const opened = sessionOpened(run.status, run.output);
            host.print(`${OPEN_RESULT_PREFIX} runs=${number} opened=${opened ? "yes" : "no"}`);
            return run.status;
        }
        const next = number + 1;
        host.print(`::warning title=iOS tests: run ${next}::${reason}`);
        host.summarize(`### iOS tests: run ${next}\n\n${reason}\n`);
        // The safaridriver of the last run continues after Vitest stops, and it can keep the session of the simulator
        host.tryCommand("pkill", "-x", "safaridriver");
        host.tryCommand("xcrun", "simctl", "terminate", host.udid ?? "booted", SAFARI);
        await host.wait(RESTART_MS);
        host.print(`========== Run ${next} of the iOS tests: ${reason}`);
    }
}
