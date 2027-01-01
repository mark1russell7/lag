/**
 * Safari in the iOS Simulator has two faults of its WebDriver session. The session can close in the middle of a
 * test file (a lost session): Vitest stops the run, and the files after it do not operate. Or safaridriver can
 * fail to open the first session at all (an open failure): no test operates. No test can see either fault. The CI
 * job of the iOS tests (`../ios/second-run.ts`) and the results collector operate the tests again in these
 * cases only. These rules are the same in both.
 */

/** The messages of a lost session in the output of Vitest. */
const SESSION_LOSS : RegExp = /Browser connection was closed while running tests|invalid session id/g;

/** The messages of a session that did not open: safaridriver waited for Safari until its own time-out. */
const SESSION_OPEN_FAILURE : RegExp = /Could not create a session|session timed out while connecting to a Safari instance|waiting for its RWIApplication to appear/g;

/** A failed test in the summary of Vitest, or in the list of failed tests. */
const FAILED_TEST = /^ *FAIL |^ *Tests +\d+ failed/m;

/** A test that operated, in the summary of Vitest or in the list of failed tests. Without a test, Vitest writes "no tests". */
const TEST_RESULT = /^ *FAIL |^ *Tests +\d+ /m;

/** The number of runs of the tests after a lost session, with the first run: one more run is permitted. */
export const LOSS_RUNS = 2;

/** The number of runs of the tests after an open failure, with the first run. A new Safari can need more than one try to open the first session. */
export const OPEN_RUNS = 3;

/** The line that the CI job prints at its end: the runs that it needed, and if a session opened in the last run. */
export const OPEN_RESULT_PREFIX = "iOS session:";

/** The output of Vitest has colors. */
function plainText(output : string) : string {
    return output.replace(/\u001b\[[0-9;]*m/g, "");
}

/** The kind of the fault of the session that an output shows. */
export type SessionFault = "open" | "lost" | "none";

/** This function tells which fault of the session an output of Vitest shows. An open failure comes first. */
export function sessionFault(output : string) : SessionFault {
    const plain = plainText(output);
    if (plain.match(SESSION_OPEN_FAILURE) !== null) return "open";
    if (plain.match(SESSION_LOSS) !== null) return "lost";
    return "none";
}

/**
 * This function tells if a WebDriver session opened in a run of the tests. A run that passed had a session, and a
 * lost session was open before. For each other failure, the output must show a test that operated: an error in the
 * configuration stops Vitest before it starts Safari.
 */
export function sessionOpened(status : number, output : string) : boolean {
    if (status === 0) return true;
    const fault = sessionFault(output);
    return fault === "lost" || (fault === "none" && TEST_RESULT.test(plainText(output)));
}

/** The decision for a failed run of the tests. */
export type SessionDecision = {
    readonly retry : boolean;
    /** This text tells why, for the log of the run. */
    readonly reason : string;
    readonly fault : SessionFault;
    /** The number of runs, with the first, that this fault permits. */
    readonly maxRuns : number;
};

/**
 * This function decides for a failed run of the tests. It gives another run only when the output has a lost session
 * or an open failure and no failed test. The caller stops at `maxRuns` runs.
 */
export function sessionLossRetry(output : string) : SessionDecision {
    const plain = plainText(output);
    const fault = sessionFault(output);
    if (fault === "none") return { retry : false, fault, maxRuns : 1, reason : "The run failed, and the session of the browser was not lost." };
    const maxRuns = fault === "open" ? OPEN_RUNS : LOSS_RUNS;
    if (FAILED_TEST.test(plain)) {
        return { retry : false, fault, maxRuns, reason : "Safari closed its WebDriver session, but a test also failed. Thus the tests do not operate again." };
    }
    const found = [...new Set(plain.match(fault === "open" ? SESSION_OPEN_FAILURE : SESSION_LOSS) ?? [])].sort();
    return {
        retry : true,
        fault,
        maxRuns,
        reason : fault === "open"
            ? `Safari in the iOS Simulator did not open a WebDriver session (${found.join(";")}), and no test failed. Thus the tests operate again, with a new safaridriver and a new Safari.`
            : `Safari in the iOS Simulator closed its WebDriver session (${found.join(";")}), and no test failed. Thus the tests operate a second time.`,
    };
}
