import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { OPEN_FAILURE_OUTPUT } from "./session-loss-fixtures.js";
import { countIosAttempts, IOS_JOB, IOS_WORKFLOWS, isWrongRecord, listIosRuns, needsIssue, readIosLog, renderIosCount, type GitHubReply, type IosAttempt } from "./ios-count.js";

const OFF_TEST = "src/offscreen-frame.test.ts > A frame off the screen > without the frame viewport, DriftLag finds the throttled timers of WebKit and records no window of them";

/** Lines of real logs of the job. */
const line = (viewport : boolean, drift : string, gap : number) : string =>
    `2026-10-27T07:33:07.6848840Z ios${viewport ? "" : ", without the frame viewport"}: longest step of a 100 ms timeout chain in the frame off the screen 1004 ms; records off the screen {"lag.drift.delay":[${drift}],"lag.macrotask.delay":[0]}; longest frame gap after ${gap} ms`;
const failLine = `2026-10-27T07:33:57.4153820Z  FAIL   browser (ios)  ${OFF_TEST}`;

const attempt = (log : string, conclusion = "failure", url = "https://example.test/1") : IosAttempt => ({ ...readIosLog(log), conclusion, url });

describe("readIosLog", () => {
    it("reads a failed test one time, without the project, also with color codes", () => {
        const colored = `\u001b[31m${failLine}\u001b[39m`;
        expect(readIosLog(`${failLine}\n${colored}\n`).failed).toEqual([OFF_TEST]);
    });

    it("reads each line of the test of a frame off the screen", () => {
        const read = readIosLog(`${line(true, "", 31)}\n${line(false, "2494", 31)}\n`);
        expect(read.offScreen).toEqual([
            { viewport : true, driftMs : [], frameGapMs : 31, busyChecksMs : [] },
            { viewport : false, driftMs : [2494], frameGapMs : 31, busyChecksMs : [] },
        ]);
    });

    it("reads the log of a run before version 0.6.0, which names the metric lag_drift_histogram", () => {
        const old = line(false, "2494", 31).replace("lag.drift.delay", "lag_drift_histogram").replace("lag.macrotask.delay", "lag_macrotask_histogram");
        expect(old).toContain("lag_drift_histogram");
        expect(readIosLog(old).offScreen).toEqual([{ viewport : false, driftMs : [2494], frameGapMs : 31, busyChecksMs : [] }]);
    });

    it("reads the busy time of each check from a new line", () => {
        expect(readIosLog(`${line(false, "2494", 31)}; busy checks [30,47]\n`).offScreen[0]?.busyChecksMs).toEqual([30, 47]);
    });

    it("reads nothing from other lines", () => {
        expect(readIosLog("Run pnpm build\nno FAIL word at the start of this line\n")).toEqual({ failed : [], offScreen : [] });
    });
});

describe("the session of a try", () => {
    it("reads the line that testIos prints", () => {
        expect(readIosLog("iOS session: runs=2 opened=yes\n").session).toEqual({ runs : 2, opened : true });
        expect(readIosLog("2026-12-22T07:00:00.0000000Z iOS session: runs=3 opened=no\n").session).toEqual({ runs : 3, opened : false });
        expect(readIosLog("nothing here\n").session).toBeUndefined();
    });

    it("reads an open failure in a log from before that line as one run with no session", () => {
        expect(readIosLog(OPEN_FAILURE_OUTPUT).session).toEqual({ runs : 1, opened : false });
    });

    it("counts the tries that needed a second run and the tries with no session, and opens an issue for the second only", () => {
        const recovered = countIosAttempts([attempt("iOS session: runs=2 opened=yes", "success"), attempt("iOS session: runs=1 opened=yes", "success")]);
        expect(recovered).toMatchObject({ attempts : 2, retriedAttempts : 1, notOpenedAttempts : 0 });
        expect(needsIssue(recovered)).toBe(false);
        expect(renderIosCount(recovered, 7)).toContain("1 of 2 attempts operated at the first run");

        const lost = countIosAttempts([attempt("iOS session: runs=3 opened=no", "success"), attempt(OPEN_FAILURE_OUTPUT, "success")]);
        expect(lost).toMatchObject({ retriedAttempts : 1, notOpenedAttempts : 2 });
        expect(needsIssue(lost)).toBe(true);
    });
});

describe("the open rate", () => {
    const opened = attempt("iOS session: runs=2 opened=yes", "success");
    const notOpened = attempt("iOS session: runs=3 opened=no");

    it("is the share of the attempts that opened a session, with the new runs", () => {
        const count = countIosAttempts([opened, opened, notOpened]);
        expect(count).toMatchObject({ openedAttempts : 2, notOpenedAttempts : 1 });
        expect(renderIosCount(count, 7)).toContain("opened in 2 of 3 attempts (66 percent)");
    });

    it("counts an attempt with no session line as not opened, and tells the number of them", () => {
        const text = renderIosCount(countIosAttempts([opened, attempt("", "failure")]), 7);
        expect(text).toContain("opened in 1 of 2 attempts (50 percent)");
        expect(text).toContain("1 attempts have no session line");
    });

    it("shows no rate for a week with no attempt", () => {
        expect(renderIosCount(countIosAttempts([]), 7)).not.toContain("Open rate");
    });
});

describe("listIosRuns", () => {
    const reply = (status : number, ids : readonly number[] = []) : GitHubReply => ({
        ok : status === 200,
        status,
        json : async () => ({ workflow_runs : ids.map(id => ({ id, run_attempt : 1 })) }),
    });
    const range = (from : number, length : number) : number[] => Array.from({ length }, (_, index) => from + index);

    it("reads the runs of each workflow, page after page", async () => {
        const runs = await listIosRuns(async (url) => {
            if (url.includes("/ios.yml/")) return reply(200, [1]);
            return url.endsWith("&page=1") ? reply(200, range(100, 100)) : reply(200, [200]);
        }, "2026-12-25");
        expect(runs.map(run => run.id)).toEqual([1, ...range(100, 100), 200]);
    });

    it("skips a workflow that GitHub does not know, but not both", async () => {
        const runs = await listIosRuns(async url => (url.includes("/ios.yml/") ? reply(404) : reply(200, [7])), "2026-12-25");
        expect(runs.map(run => run.id)).toEqual([7]);
        await expect(listIosRuns(async () => reply(404), "2026-12-25")).rejects.toThrow("none of the workflows");
    });

    it("gives an error for each other failure", async () => {
        await expect(listIosRuns(async () => reply(403), "2026-12-25")).rejects.toThrow("GitHub gave 403");
    });

    it("reads each workflow file that holds the job", () => {
        const folder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../.github/workflows");
        const holders = readdirSync(folder).filter(file => readFileSync(path.join(folder, file), "utf8").includes(`name: ${IOS_JOB}\n`));
        expect(holders).not.toEqual([]);
        expect(IOS_WORKFLOWS).toEqual(expect.arrayContaining(holders));
    });
});

describe("isWrongRecord", () => {
    it("takes a drift value or a frame gap of 1 s or more, and only those", () => {
        expect(isWrongRecord({ viewport : false, driftMs : [2494], frameGapMs : 31, busyChecksMs : [] })).toBe(true);
        expect(isWrongRecord({ viewport : false, driftMs : [], frameGapMs : 6_017, busyChecksMs : [] })).toBe(true);
        expect(isWrongRecord({ viewport : false, driftMs : [], frameGapMs : 999, busyChecksMs : [] })).toBe(false);
    });
});

describe("countIosAttempts", () => {
    it("counts by test name and keeps the attempt of each wrong record", () => {
        const count = countIosAttempts([
            attempt(`${failLine}\n${line(false, "3085", 153)}\n`),
            attempt(`${failLine}\n${line(false, "", 6_015)}\n`, "failure", "https://example.test/2"),
            attempt(line(true, "", 31), "success", "https://example.test/3"),
        ]);
        expect(count.attempts).toBe(3);
        expect(count.failedAttempts).toBe(2);
        expect(count.byTest).toEqual([{ name : OFF_TEST, attempts : 2 }]);
        expect(count.wrong.map(row => row.url)).toEqual(["https://example.test/1", "https://example.test/2"]);
    });

    it("needs an issue for a failed test, a wrong record in a passed attempt, a failure with no test name, or a log not read", () => {
        const clean = countIosAttempts([attempt(line(true, "", 31), "success")]);
        expect(needsIssue(clean)).toBe(false);
        expect(needsIssue(countIosAttempts([attempt(failLine)]))).toBe(true);
        expect(needsIssue(countIosAttempts([attempt(line(false, "2494", 31), "success")]))).toBe(true);
        expect(needsIssue(countIosAttempts([attempt("", "failure")]))).toBe(true);
        expect(needsIssue(countIosAttempts([], 1))).toBe(true);
    });
});

describe("renderIosCount", () => {
    it("says that the list of wrong records can be short, and names the values", () => {
        const text = renderIosCount(countIosAttempts([attempt(`${failLine}\n${line(false, "2494", 31)}\n`)]), 7);
        expect(text).toContain("1 finished attempts in the last 7 days. 1 failed.");
        expect(text).toContain("| [log](https://example.test/1) | no | 2494 | 31 | none |");
        expect(text).toContain("short of the real count");
    });

    it("says so when nothing failed", () => {
        expect(renderIosCount(countIosAttempts([attempt(line(true, "", 31), "success")]), 7)).toContain("No test failed");
    });
});
