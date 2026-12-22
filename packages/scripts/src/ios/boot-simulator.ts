/** This script boots the newest iPhone simulator of the macOS runner (refer to simulator.ts). */
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { bootNewestIphone } from "./simulator.js";

const environmentFile = process.env["GITHUB_ENV"];
if (!environmentFile) throw new Error("The script needs GITHUB_ENV: it gives LAG_IOS_UDID to the next steps of the job.");

await bootNewestIphone({
    xcrun : (...args) => execFileSync("xcrun", args, { encoding : "utf8", stdio : ["ignore", "pipe", "inherit"], maxBuffer : 64 * 1024 * 1024 }),
    wait : async (ms) => { await wait(ms); },
    print : (line) => console.log(line),
    setVariable : (name, value) => appendFileSync(environmentFile, `${name}=${value}\n`),
});
