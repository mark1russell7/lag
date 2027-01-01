/**
 * This module counts the failures of the iOS simulator job. A failure of this job does not stop a merge or a release,
 * so a person needs one place that shows the failures. The count goes by test name. A wrong record is a lag value
 * that a frame off the screen recorded: the monitors must pause there, so that value did not happen.
 */

import { OPEN_RESULT_PREFIX, sessionFault } from "./session-loss.js";

/** The name of the job in its workflow. */
export const IOS_JOB = "Browser tests (Safari on iOS, simulator)";

/**
 * The workflows that can hold the job. The count reads the runs of each of them, so a move of the job from one
 * to the other loses no try. A test compares this list with the files of `.github/workflows`.
 */
export const IOS_WORKFLOWS = ["ios.yml", "ci.yml"] as const;

/** One run of a workflow. */
export type WorkflowRun = { readonly id : number; readonly run_attempt : number };

/** The part of a reply of GitHub that the count reads. */
export type GitHubReply = Pick<Response, "ok" | "status" | "json">;

const RUNS_PER_PAGE = 100;
const MAX_PAGES = 5;

/**
 * This function lists the runs of `IOS_WORKFLOWS` from a day. GitHub gives 404 for a workflow that is not yet on the
 * main branch, and the function skips it. It gives an error for each other failure, and when GitHub knows none of the workflows.
 */
export async function listIosRuns(get : (path : string) => Promise<GitHubReply>, since : string) : Promise<WorkflowRun[]> {
    const runs : WorkflowRun[] = [];
    let known = 0;
    for (const workflow of IOS_WORKFLOWS) {
        for (let page = 1; page <= MAX_PAGES; page++) {
            const path = `actions/workflows/${workflow}/runs?created=%3E%3D${since}&per_page=${RUNS_PER_PAGE}&page=${page}`;
            const reply = await get(path);
            if (reply.status === 404 && page === 1) break;
            if (!reply.ok) throw new Error(`GitHub gave ${reply.status} for ${path}.`);
            if (page === 1) known++;
            const { workflow_runs : found } = (await reply.json()) as { workflow_runs : WorkflowRun[] };
            runs.push(...found);
            if (found.length < RUNS_PER_PAGE) break;
        }
    }
    if (known === 0) throw new Error(`GitHub knows none of the workflows ${IOS_WORKFLOWS.join(", ")}.`);
    return runs;
}

/** A frame gap of this duration or more, off the screen, is a wrong record. The test of the frame has the same limit. */
export const WRONG_FRAME_GAP_MS = 1_000;

/** One line of the test of a frame off the screen. */
export type OffScreenRead = {
    /** True when the monitors had the frame viewport. */
    readonly viewport : boolean;
    /** The values of DriftLag that the test keeps: only the values from before the frame came back. */
    readonly driftMs : readonly number[];
    readonly frameGapMs : number;
    /** The busy time of each check of a long step that found a busy thread. An old log does not hold these values. */
    readonly busyChecksMs : readonly number[];
};

/** The runs of the tests in one try of the job, and if a WebDriver session opened in the last run. */
export type SessionRead = {
    readonly runs : number;
    readonly opened : boolean;
};

/** The facts of the log of one try of the job. */
export type IosLogRead = {
    /** The session of the try: the line of `testIos`, or an open failure in a log from before that line. None when the log has neither. */
    readonly session? : SessionRead;
    /** The name of each failed test, one time. */
    readonly failed : readonly string[];
    readonly offScreen : readonly OffScreenRead[];
};

/** One try of the job. */
export type IosAttempt = IosLogRead & {
    readonly url : string;
    readonly conclusion : string;
};

/** One wrong record, with the try that shows it. */
export type WrongRecord = OffScreenRead & { readonly url : string };

/** The count of a period. */
export type IosCount = {
    readonly attempts : number;
    readonly failedAttempts : number;
    /** The number of tries for each test name, largest first. */
    readonly byTest : ReadonlyArray<{ readonly name : string; readonly attempts : number }>;
    readonly wrong : readonly WrongRecord[];
    /** The tries that needed more than one run of the tests, because a session was lost or did not open. */
    readonly retriedAttempts : number;
    /** The tries in which no session opened in the last run: the tests did not operate. */
    readonly notOpenedAttempts : number;
    /** The tries in which a WebDriver session opened, also after a new run. */
    readonly openedAttempts : number;
    /** The tries with no log to read. The count does not hold them. */
    readonly unread : number;
};

const ESCAPE_CODE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");
const FAILED_TEST = /^(?:\d{4}-\d\d-\d\dT[\d:.]+Z)?\s*FAIL\s+(?:browser \([^)]*\)\s+)?(.+\S)\s*$/;
const SESSION_LINE = new RegExp(`${OPEN_RESULT_PREFIX} runs=(\\d+) opened=(yes|no)`);
const OFF_SCREEN = /(, without the frame viewport)?: longest step of a 100 ms timeout chain .* records off the screen (\{.*\}); longest frame gap after (\d+) ms(?:; busy checks (\[[^\]]*\]))?/;

/** This function reads the log of one try of the job. */
export function readIosLog(log : string) : IosLogRead {
    const failed = new Set<string>();
    const offScreen : OffScreenRead[] = [];
    let session : SessionRead | undefined;
    for (const raw of log.split(/\r?\n/)) {
        const line = raw.replace(ESCAPE_CODE, "");
        const test = FAILED_TEST.exec(line);
        if (test?.[1] !== undefined) failed.add(test[1]);
        const lineRead = SESSION_LINE.exec(line);
        if (lineRead?.[1] !== undefined) session = { runs : Number(lineRead[1]), opened : lineRead[2] === "yes" };
        const read = OFF_SCREEN.exec(line);
        if (read?.[2] !== undefined && read[3] !== undefined) {
            // The log of a run before version 0.6.0 names the metric lag_drift_histogram
            const records = JSON.parse(read[2]) as { "lag.drift.delay"? : number[]; lag_drift_histogram? : number[] };
            offScreen.push({ viewport : read[1] === undefined, driftMs : records["lag.drift.delay"] ?? records.lag_drift_histogram ?? [], frameGapMs : Number(read[3]), busyChecksMs : read[4] === undefined ? [] : (JSON.parse(read[4]) as number[]) });
        }
    }
    // A log from before the line of the script: an open failure in it ended the try, with one run
    if (session === undefined && sessionFault(log) === "open") session = { runs : 1, opened : false };
    return session === undefined ? { failed : [...failed], offScreen } : { failed : [...failed], offScreen, session };
}

/** This function tells if a line of the test holds a value that did not happen. */
export function isWrongRecord(read : OffScreenRead) : boolean {
    return read.driftMs.length > 0 || read.frameGapMs >= WRONG_FRAME_GAP_MS;
}

/** This function counts the tries of a period. */
export function countIosAttempts(attempts : readonly IosAttempt[], unread = 0) : IosCount {
    const byTest = new Map<string, number>();
    for (const attempt of attempts) {
        for (const name of attempt.failed) byTest.set(name, (byTest.get(name) ?? 0) + 1);
    }
    return {
        attempts : attempts.length,
        failedAttempts : attempts.filter(attempt => attempt.conclusion === "failure").length,
        byTest : [...byTest].map(([name, count]) => ({ name, attempts : count })).sort((a, b) => b.attempts - a.attempts || (a.name < b.name ? -1 : 1)),
        wrong : attempts.flatMap(attempt => attempt.offScreen.filter(isWrongRecord).map(read => ({ ...read, url : attempt.url }))),
        retriedAttempts : attempts.filter(attempt => (attempt.session?.runs ?? 1) > 1).length,
        notOpenedAttempts : attempts.filter(attempt => attempt.session?.opened === false).length,
        openedAttempts : attempts.filter(attempt => attempt.session?.opened === true).length,
        unread,
    };
}

/**
 * This function tells if a count needs an issue. It needs one when a test failed, no session opened,
 * a wrong record shows, or a log was not read.
 */
export function needsIssue(count : IosCount) : boolean {
    return count.byTest.length > 0 || count.wrong.length > 0 || count.failedAttempts > 0 || count.notOpenedAttempts > 0 || count.unread > 0;
}

/** This function gives the Markdown of a count. */
export function renderIosCount(count : IosCount, days : number) : string {
    const lines = [
        `The job \`${IOS_JOB}\` had ${count.attempts} finished attempts in the last ${days} days. ${count.failedAttempts} failed. ${count.unread} logs were not read.`,
        "",
    ];
    if (count.attempts > 0) {
        const noLine = count.attempts - count.openedAttempts - count.notOpenedAttempts;
        lines.push(`Open rate: a WebDriver session opened in ${count.openedAttempts} of ${count.attempts} attempts (${Math.floor((100 * count.openedAttempts) / count.attempts)} percent), with the new runs. ${noLine} attempts have no session line in the log: the job ended before the tests, and the rate counts them as not opened.`, "");
    }
    lines.push(`Session: ${count.retriedAttempts} attempts needed more than one run of the tests, and in ${count.notOpenedAttempts} no WebDriver session opened. ${count.attempts - count.retriedAttempts} of ${count.attempts} attempts operated at the first run.`, "");
    if (count.byTest.length > 0) {
        lines.push("| Test | Attempts |", "| --- | ---: |");
        for (const row of count.byTest) lines.push(`| ${row.name.replaceAll("|", "\\|")} | ${row.attempts} |`);
        lines.push("");
    }
    if (count.wrong.length > 0) {
        lines.push(
            "## Wrong records",
            "",
            "Each row is a lag value of a frame off the screen. The monitors must pause there, so the value did not happen. The test keeps only the values from before the frame came back, so this list can be short of the real count.",
            "",
            "| Attempt | Frame viewport | DriftLag values (ms) | Longest frame gap (ms) | Busy checks (ms) |",
            "| --- | --- | ---: | ---: | ---: |",
        );
        for (const row of count.wrong) lines.push(`| [log](${row.url}) | ${row.viewport ? "yes" : "no"} | ${row.driftMs.join(", ") || "none"} | ${row.frameGapMs} | ${row.busyChecksMs.join(", ") || "none"} |`);
        lines.push("");
    }
    if (!needsIssue(count)) lines.push("No test failed, and no wrong record shows.", "");
    return lines.join("\n");
}
