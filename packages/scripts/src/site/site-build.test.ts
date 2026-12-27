import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BROWSER_REPORTS_DIR, buildSite, DEPLOY_WORKFLOW, downloadMutationReport, MUTATION_DIR, MUTATION_WORKFLOW, requireBrowserReports, requireResults, RESULTS_INDEX, resultsOptions, type BuildHost } from "./site-build.js";

const RUNS = [
    { databaseId : 2, headSha : "bbb", createdAt : "2026-12-20T00:00:00Z", conclusion : "failure" },
    { databaseId : 1, headSha : "aaa", createdAt : "2026-12-13T00:00:00Z", conclusion : "success" },
];
const RESULTS = JSON.stringify({ runs : [{ id : "run" }] });

/** This function gives a runner that records its commands. A command that starts with a text of `fail` fails. */
function fakeHost({ workflow, fail = [], reports = ["reports-chromium"] } : { workflow? : string; fail? : string[]; reports? : string[] } = {}) : { host : BuildHost; commands : string[]; files : Map<string, string>; lines : string[] } {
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
            list : (folder) => (folder === BROWSER_REPORTS_DIR ? reports : []),
            writeText : (file, text) => { files.set(file, text); },
            print : (line) => { lines.push(line); },
        },
    };
}

/** The text of a file, from the root of the repository. */
const repoText = (file : string) : string => readFileSync(new URL(`../../../../${file}`, import.meta.url), "utf8");

/** The value of the key `name` of a workflow file. */
const workflowName = (file : string) : string | undefined => /^name: (.+)$/m.exec(repoText(`.github/workflows/${file}`))?.[1];

/** The lines of each job of a workflow file, with the id of the job as the key. */
function workflowJobs(file : string) : Map<string, string> {
    const text = repoText(`.github/workflows/${file}`);
    const parts = text.slice(text.indexOf("\njobs:\n")).split(/^ {2}([\w-]+):\n/m).slice(1);
    return new Map(parts.flatMap((id, index) => (index % 2 === 0 ? [[id, parts[index + 1] ?? ""] as const] : [])));
}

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

    it("stops a deploy with no reports of the browser jobs, and not a check", () => {
        const deploy = fakeHost({ workflow : DEPLOY_WORKFLOW, reports : [] });
        expect(() => buildSite(deploy.host)).toThrow("no results of the browser jobs");
        expect(deploy.commands).toEqual([]);
        expect(() => buildSite(fakeHost({ workflow : "CI", reports : [] }).host)).not.toThrow();
        expect(() => requireBrowserReports(["index.json"])).toThrow("has no folder reports-*");
    });

    it("knows the names of the workflow files", () => {
        expect(workflowName("pages.yml")).toBe(DEPLOY_WORKFLOW);
        expect(workflowName("ci.yml")).not.toBe(DEPLOY_WORKFLOW);
        expect(workflowName(MUTATION_WORKFLOW)).toBeDefined();
    });
});

describe("the shared Pages workflow", () => {
    const site = JSON.parse(repoText(".github/site.json")) as Record<string, unknown>;
    const pages = workflowJobs("pages.yml");
    const reportJobs = [...pages].filter(([, text]) => text.includes("--export-reports="));

    it("starts the build of this module, and puts the reports where the build reads them", () => {
        expect(site["build"]).toBe("pnpm site:build");
        expect(site["artifacts-path"]).toBe(BROWSER_REPORTS_DIR);
        // The list of the mutation runs needs the token of the job
        expect(site["github-token"]).toBe(true);
    });

    it("gets the reports of each browser job", () => {
        expect(reportJobs.map(([id]) => id)).toEqual(["browser", "safari", "ios"]);
        expect(site["artifacts"]).toBe("reports-*");
        for (const [, text] of reportJobs) expect(text).toMatch(/^ {10}name: reports-\S/m);
        expect(pages.get("pages")).toContain(`needs: [${reportJobs.map(([id]) => id).join(", ")}]`);
    });

    it("installs the Chromium of the overhead benchmark too, because the two packages have one Playwright version", () => {
        // The workflow installs the browsers of @lag/site only, and `pnpm results` starts the benchmark of @lag/integration-tests
        expect(site["playwright-command"]).toBe("pnpm --filter @lag/site exec playwright");
        const importers = repoText("pnpm-lock.yaml").split(/^ {2}(?=\S)/m);
        const versionIn = (folder : string) : string | undefined =>
            /^ {6}playwright:\n {8}specifier: .+\n {8}version: (\S+)/m.exec(importers.find(text => text.startsWith(`${folder}:\n`)) ?? "")?.[1];
        expect(versionIn("packages/site")).toMatch(/^\d+\.\d+\.\d+/);
        expect(versionIn("packages/lag-integration-tests")).toBe(versionIn("packages/site"));
    });

    it("is the only deploy of the site", () => {
        expect([...pages.keys()]).toEqual([...reportJobs.map(([id]) => id), "pages"]);
        expect(pages.get("pages")).toContain("uses: mark1russell7/template/.github/workflows/reusable-pages.yml@");
        expect(repoText(".github/workflows/pages.yml")).not.toContain("actions/deploy-pages@");
    });

    it("gives the roadmap to the Status page", () => {
        expect(site["roadmap"]).toBe("docs/ROADMAP.md");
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
