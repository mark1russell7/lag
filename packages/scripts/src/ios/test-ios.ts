/**
 * This script operates the browser tests in Safari on iOS (`pnpm run test:ios`)
 * in the current folder. It operates them again after a WebDriver session
 * that was lost or did not open (refer to second-run.ts).
 */
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { testIos, type TestRun } from "./second-run.js";

/** This function starts the tests. Their output goes to the log at once, and the function also keeps it. */
function runTests() : Promise<TestRun> {
    return new Promise((resolve, reject) => {
        const child = spawn("pnpm", ["run", "test:ios"], { stdio : ["inherit", "pipe", "pipe"] });
        const chunks : Buffer[] = [];
        child.stdout.on("data", (chunk : Buffer) => { chunks.push(chunk); process.stdout.write(chunk); });
        child.stderr.on("data", (chunk : Buffer) => { chunks.push(chunk); process.stderr.write(chunk); });
        child.on("error", reject);
        child.on("close", (code) => resolve({ status : code ?? 1, output : Buffer.concat(chunks).toString("utf8") }));
    });
}

const summaryFile = process.env["GITHUB_STEP_SUMMARY"];

process.exitCode = await testIos({
    runTests,
    tryCommand : (command, ...args) => { spawnSync(command, args, { stdio : "inherit" }); },
    wait : async (ms) => { await wait(ms); },
    print : (line) => console.log(line),
    summarize : (markdown) => { if (summaryFile) appendFileSync(summaryFile, markdown); },
    udid : process.env["LAG_IOS_UDID"] || undefined,
});
