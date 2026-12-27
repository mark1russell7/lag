/** This script builds the website with its test results and its data stamp (refer to site-build.ts). */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSite } from "./site-build.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");

buildSite({
    workflow : process.env["GITHUB_WORKFLOW"],
    run : (command, ...args) => spawnSync(command, args, { cwd : root, stdio : "inherit" }).status ?? 1,
    read : (command, ...args) => execFileSync(command, args, { cwd : root, encoding : "utf8", stdio : ["ignore", "pipe", "inherit"] }),
    readText : (file) => (existsSync(path.join(root, file)) ? readFileSync(path.join(root, file), "utf8") : undefined),
    list : (folder) => (existsSync(path.join(root, folder)) ? readdirSync(path.join(root, folder)) : []),
    writeText : (file, text) => writeFileSync(path.join(root, file), text),
    print : (line) => console.log(line),
});
