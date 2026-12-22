import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { OPEN_FAILURE_OUTPUT } from "./session-loss-fixtures.js";
import { OPEN_RESULT_PREFIX, sessionLossRetry } from "./session-loss.js";

/**
 * These tests run `.github/scripts/test-ios.sh` with a fake `pnpm`, so each run of the tests gives a set output. They
 * hold the shell rules and the rules of `session-loss.ts` equal: the script must make the same decision as the function.
 */
const SCRIPT = path.resolve(import.meta.dirname, "../../../../.github/scripts/test-ios.sh");
const LOST = "Error: Browser connection was closed while running tests\nWebDriverError: invalid session id\n";
const FAILED = ` FAIL  src/drift.test.ts > drift\n${LOST}`;
const PASSED = " Test Files  9 passed (9)\n      Tests  120 passed (120)\n";

const folders : string[] = [];
afterAll(() => { for (const folder of folders) rmSync(folder, { recursive : true, force : true }); });

/** Runs the script. Run number n of the tests prints `outputs[n - 1]` and exits 0 only for a passing output. */
function runScript(outputs : readonly string[]) : { status : number; out : string; runs : number } {
    const folder = mkdtempSync(path.join(tmpdir(), "test-ios-"));
    folders.push(folder);
    const bin = path.join(folder, "bin");
    mkdirSync(bin);
    outputs.forEach((output, index) => writeFileSync(path.join(folder, `run-${index + 1}.txt`), output));
    const fake = (name : string, body : string) : void => {
        writeFileSync(path.join(bin, name), `#!/usr/bin/env bash\n${body}\n`);
        chmodSync(path.join(bin, name), 0o755);
    };
    // The fake pnpm counts its runs, and fails when the output is not a pass. Without more outputs it repeats the last.
    fake("pnpm", `dir="${folder}"; n=$(( $(cat "$dir/count" 2>/dev/null || echo 0) + 1 )); echo $n > "$dir/count"\nf="$dir/run-$n.txt"; [ -f "$f" ] || f="$dir/run-${outputs.length}.txt"\ncat "$f"; grep -q 'passed (' "$f" && ! grep -q 'Errors' "$f"`);
    for (const name of ["pkill", "xcrun", "sleep"]) fake(name, "exit 0");
    const result = spawnSync("bash", [SCRIPT], { cwd : folder, encoding : "utf8", env : { ...process.env, PATH : `${bin}:${process.env["PATH"]}`, GITHUB_STEP_SUMMARY : "", LAG_IOS_UDID : "" }, timeout : 20_000 });
    const runs = Number(readFileSync(path.join(folder, "count"), "utf8"));
    return { status : result.status ?? -1, out : `${result.stdout}${result.stderr}`, runs };
}

/** What `session-loss.ts` decides for the same runs. */
function simulate(outputs : readonly string[]) : { runs : number; passed : boolean } {
    for (let run = 1; ; run++) {
        const output = outputs[Math.min(run, outputs.length) - 1] ?? "";
        if (/passed \(/.test(output) && !/Errors/.test(output)) return { runs : run, passed : true };
        const decision = sessionLossRetry(output);
        if (!decision.retry || run >= decision.maxRuns) return { runs : run, passed : false };
    }
}

const OPEN = OPEN_FAILURE_OUTPUT;
const SCENARIOS : ReadonlyArray<readonly [string, readonly string[], "yes" | "no"]> = [
    ["a pass at the first run", [PASSED], "yes"],
    ["an open failure, then a pass", [OPEN, PASSED], "yes"],
    ["two open failures, then a pass", [OPEN, OPEN, PASSED], "yes"],
    ["an open failure in each of the three runs", [OPEN], "no"],
    ["a lost session, then a pass", [LOST, PASSED], "yes"],
    ["a lost session in each run", [LOST], "yes"],
    ["a lost session with a failed test", [FAILED, PASSED], "yes"],
    ["an open failure with a failed test", [`${OPEN}\n FAIL  src/a.test.ts > a\n`, PASSED], "no"],
    ["another failure", ["Error: Cannot find module 'vitest'\n", PASSED], "yes"],
];

describe("test-ios.sh", () => {
    for (const [name, outputs, opened] of SCENARIOS) {
        it(`decides as session-loss.ts does: ${name}`, () => {
            const expected = simulate(outputs);
            const result = runScript(outputs);
            expect(result.runs).toBe(expected.runs);
            expect(result.status === 0).toBe(expected.passed);
            expect(result.out).toContain(`${OPEN_RESULT_PREFIX} runs=${expected.runs} opened=${opened}`);
        });
    }

    it("operates three times for an open failure, and the third failure fails the step", () => {
        const result = runScript([OPEN]);
        expect(result.runs).toBe(3);
        expect(result.status).not.toBe(0);
        expect(result.out).toContain("::warning title=iOS tests: run 2::");
        expect(result.out).toContain("::warning title=iOS tests: run 3::");
    });
});
