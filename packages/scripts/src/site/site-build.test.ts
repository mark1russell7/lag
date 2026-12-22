import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildSite, DEPLOY_WORKFLOW, downloadMutationReport, MUTATION_DIR, MUTATION_WORKFLOW, requireResults, RESULTS_INDEX, resultsOptions, type BuildHost } from "./site-build.js";

const RUNS = [
    { databaseId : 2, headSha : "bbb", createdAt : "2026-12-20T00:00:00Z", conclusion : "failure" },
    { databaseId : 1, headSha : "aaa", createdAt : "2026-12-13T00:00:00Z", conclusion : "success" },
];
const RESULTS = JSON.stringify({ runs : [{ id : "run" }] });

/** This function gives a runner that records its commands. A command that starts with a text of `fail` fails. */
function fakeHost({ workflow, fail = [] } : { workflow? : string; fail? : string[] } = {}) : { host : BuildHost; commands : string[]; files : Map<string, string>; lines : string[] } {
    const commands : string[] = [];
    const lines : string[] = [];
    const files = new Map<string, string>([[RESULTS_INDEX, RESULTS]]);
    const fails = (line : string) : boolean => fail.some(start => line.startsWith(start));
    return {
        commands,
        files,
        lines,
        host : {
            workflow,
            run : (...command) => {
                commands.push(command.join(" "));
                return fails(command.join(" ")) ? 1 : 0;
            },
            read : (...command) => {
                if (fails(command.join(" "))) throw new Error("no access");
                return JSON.stringify(RUNS);
            },
            readText : (file) => files.get(file),
            writeText : (file, text) => { files.set(file, text); },
            print : (line) => { lines.push(line); },
        },
    };
}

/** The value of the key `name` of a workflow file. */
const workflowName = (file : string) : string | undefined =>
    /^name: (.+)$/m.exec(readFileSync(new URL(`../../../../.github/workflows/${file}`, import.meta.url), "utf8"))?.[1];

describe("buildSite", () => {
    it("builds the site of a deploy with the reports of the browser jobs and the mutation report", () => {
        const { host, commands } = fakeHost({ workflow : DEPLOY_WORKFLOW });
        buildSite(host);
        expect(commands).toEqual([
            "pnpm build",
            `gh run download 2 --name mutation-report --dir ${MUTATION_DIR}`,
            "pnpm results --skip-browser --import-reports=browser-reports",
            "pnpm --filter @lag/site build",
            "pnpm results:stamp",
        ]);
    });

    it.each(["CI", undefined])("builds the site of a check with the unit tests only (workflow %s)", (workflow) => {
        const { host, commands } = fakeHost(workflow === undefined ? {} : { workflow });
        buildSite(host);
        expect(commands).toEqual(["pnpm build", `pnpm results ${resultsOptions(false).join(" ")}`, "pnpm --filter @lag/site build", "pnpm results:stamp"]);
    });

    it("builds the site when a test failed, with a warning", () => {
        const { host, commands, lines } = fakeHost({ fail : ["pnpm results --"] });
        buildSite(host);
        expect(commands.at(-1)).toBe("pnpm results:stamp");
        expect(lines.some(line => line.startsWith("::warning title=Test results::"))).toBe(true);
    });

    it("stops before the build of the site when the collector wrote no results", () => {
        const { host, commands, files } = fakeHost();
        files.clear();
        expect(() => buildSite(host)).toThrow("The collector wrote no");
        expect(commands).not.toContain("pnpm --filter @lag/site build");
    });

    it.each(["pnpm build", "pnpm --filter @lag/site build", "pnpm results:stamp"])("fails when %s fails", (command) => {
        const { host } = fakeHost({ fail : [command] });
        expect(() => buildSite(host)).toThrow(`${command} ended with exit code 1`);
    });

    it("knows the names of the workflow files", () => {
        expect(workflowName("pages.yml")).toBe(DEPLOY_WORKFLOW);
        expect(workflowName("ci.yml")).not.toBe(DEPLOY_WORKFLOW);
        expect(workflowName(MUTATION_WORKFLOW)).toBeDefined();
    });
});

describe("downloadMutationReport", () => {
    it("takes the newest run with a report, also when the run failed, and writes its commit and time", () => {
        const { host, files } = fakeHost();
        expect(downloadMutationReport(host)).toBe(true);
        expect(JSON.parse(files.get(`${MUTATION_DIR}/mutation-run.json`) ?? "")).toEqual({ commit : "bbb", createdAt : "2026-12-20T00:00:00Z" });
    });

    it("takes the run before it when the newest run has no report", () => {
        const { host, files } = fakeHost({ fail : ["gh run download 2"] });
        expect(downloadMutationReport(host)).toBe(true);
        expect(JSON.parse(files.get(`${MUTATION_DIR}/mutation-run.json`) ?? "")).toMatchObject({ commit : "aaa" });
    });

    it.each([["gh run download"], ["gh run list"]])("warns and continues when %s fails", (command) => {
        const { host, lines } = fakeHost({ fail : [command] });
        expect(downloadMutationReport(host)).toBe(false);
        expect(lines[0]).toMatch(/^::warning title=Mutation report::/);
    });
});

describe("requireResults", () => {
    it("accepts an index with a run, and refuses an index with no run", () => {
        expect(() => requireResults(RESULTS)).not.toThrow();
        expect(() => requireResults(JSON.stringify({ runs : [] }))).toThrow("has no runs");
        expect(() => requireResults("{}")).toThrow("has no runs");
    });
});
