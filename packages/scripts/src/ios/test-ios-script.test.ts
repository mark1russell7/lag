import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { OPEN_RESULT_PREFIX } from "../results/session-loss.js";

/**
 * These tests start the real `.github/scripts/test-ios.sh` with a fake `pnpm`. They hold the path from the CI step to
 * `testIos`: the exit code of the step and the line that the weekly count reads. The rules of the new runs
 * have their tests in second-run.test.ts, with no real wait.
 */
const SCRIPT = path.resolve(import.meta.dirname, "../../../../.github/scripts/test-ios.sh");

const folders : string[] = [];
afterAll(() => { for (const folder of folders) rmSync(folder, { recursive : true, force : true }); });

/** This function starts the script. The fake `pnpm` prints `output` and ends with `status`. */
function runScript(output : string, status : number) : { status : number | null; out : string } {
    const folder = mkdtempSync(path.join(tmpdir(), "test-ios-"));
    folders.push(folder);
    writeFileSync(path.join(folder, "pnpm"), `#!/usr/bin/env bash\necho "${output}"\nexit ${status}\n`);
    chmodSync(path.join(folder, "pnpm"), 0o755);
    const result = spawnSync("bash", [SCRIPT], { cwd : folder, encoding : "utf8", env : { ...process.env, PATH : `${folder}${path.delimiter}${process.env["PATH"]}`, GITHUB_STEP_SUMMARY : "", LAG_IOS_UDID : "" }, timeout : 20_000 });
    return { status : result.status, out : `${result.stdout}${result.stderr}` };
}

// The launcher and the shebang of the fake need a POSIX system, as the runners of CI are
describe.skipIf(process.platform === "win32")("test-ios.sh", () => {
    it("passes when the tests pass, and prints the line of the session", () => {
        const { status, out } = runScript("Tests  120 passed (120)", 0);
        expect(out).toContain(`${OPEN_RESULT_PREFIX} runs=1 opened=yes`);
        expect(status).toBe(0);
    }, 30_000);

    it("gives the exit code of a failure that is not a fault of the session, after one run", () => {
        const { status, out } = runScript("Error: Cannot find module", 3);
        expect(out).toContain(`${OPEN_RESULT_PREFIX} runs=1 opened=yes`);
        expect(status).toBe(3);
    }, 30_000);
});
