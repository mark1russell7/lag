import { sessionLossRetry } from "../results/session-loss.js";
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
 * a second time in one case only: Safari lost its WebDriver session, and no
 * test failed (refer to `sessionLossRetry`). The second run gets a new
 * safaridriver and a new Safari, and a warning shows the reason.
 *
 * All other failures end the step at once, and the second run gets no third run.
 * The function gives the exit code of the step.
 */
export async function testIos(host : TestHost) : Promise<number> {
    const first = await host.runTests();
    if (first.status === 0) return 0;
    const { retry, reason } = sessionLossRetry(first.output);
    if (!retry) {
        host.print(`::error title=iOS tests::${reason}`);
        return first.status;
    }
    host.print(`::warning title=iOS tests: second run::${reason}`);
    host.summarize(`### iOS tests: second run\n\n${reason}\n`);
    // The safaridriver of the first run continues after Vitest stops, and it can keep the session of the simulator
    host.tryCommand("pkill", "-x", "safaridriver");
    host.tryCommand("xcrun", "simctl", "terminate", host.udid ?? "booted", SAFARI);
    await host.wait(RESTART_MS);
    host.print(`========== Second run of the iOS tests: ${reason}`);
    const second = await host.runTests();
    host.print(`========== The second run of the iOS tests ended with exit code ${second.status}`);
    return second.status;
}
