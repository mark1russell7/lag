/**
 * This module holds the build of the website as the Pages workflow and the
 * check of a pull request start it. The two start the same command, so they
 * build the same site. Only the source of the test results differs.
 */

/** The name of the workflow that deploys the site (.github/workflows/pages.yml). */
export const DEPLOY_WORKFLOW = "Pages";

/** The workflow whose artifact is the mutation report. */
export const MUTATION_WORKFLOW = "mutation.yml";

/** The folder of the mutation report, from the root of the repository. */
export const MUTATION_DIR = "packages/lag/reports/mutation";

/** The folder with one folder of reports for each browser job, from the root of the repository. */
export const BROWSER_REPORTS_DIR = "browser-reports";

/** The index that the results viewer of the site reads. */
export const RESULTS_INDEX = "packages/site/public/data/results/index.json";

/** One run of the mutation workflow, as `gh run list --json` gives it. */
export type MutationRun = { databaseId : number; headSha : string; createdAt : string; conclusion : string };

/** The operations of the runner that the build uses. */
export interface BuildHost {
    /** The name of the workflow that starts the build, or undefined on another computer. */
    readonly workflow : string | undefined;
    /** This function starts a command in the root of the repository, shows its output, and gives its exit code. */
    readonly run : (command : string, ...args : string[]) => number;
    /** This function starts a command, and gives its output. It throws when the command fails. */
    readonly read : (command : string, ...args : string[]) => string;
    /** This function gives the text of a file, or undefined when the file does not exist. */
    readonly readText : (file : string) => string | undefined;
    /** This function gives the names in a folder, or an empty list when the folder does not exist. */
    readonly list : (folder : string) => readonly string[];
    /** This function writes a file. */
    readonly writeText : (file : string, text : string) => void;
    /** This function writes a line to the log of the job. */
    readonly print : (line : string) => void;
}

/**
 * This function gives the options of `pnpm results`. The deploy measures the
 * overhead, and it adds the reports of the browser jobs and the mutation
 * report. The check of a pull request has no such jobs before it. Its results
 * are the unit tests only, so the results page and its data stamp have a run.
 */
export function resultsOptions(deploys : boolean) : string[] {
    return deploys
        ? ["--skip-browser", `--import-reports=${BROWSER_REPORTS_DIR}`]
        : ["--skip-browser", "--skip-overhead", "--skip-site", "--no-mutation"];
}

/**
 * This function downloads the newest mutation report of main. The weekly
 * workflow uploads its report also when the score is below its threshold.
 * Thus the function takes the newest completed run, and not only a successful
 * run: a score that falls must show on the site. A run with no report does
 * not count. `mutation-run.json` gives the collector the commit and the time.
 *
 * The site also builds with no report. The function gives true when it has one.
 */
export function downloadMutationReport(host : BuildHost) : boolean {
    let runs : MutationRun[];
    try {
        runs = JSON.parse(host.read("gh", "run", "list", "--workflow", MUTATION_WORKFLOW, "--branch", "main", "--status", "completed",
            "--limit", "10", "--json", "databaseId,headSha,createdAt,conclusion")) as MutationRun[];
    } catch (error) {
        host.print(`::warning title=Mutation report::The list of the mutation runs is not available: ${String(error)}`);
        return false;
    }
    for (const { databaseId, headSha, createdAt, conclusion } of runs) {
        if (host.run("gh", "run", "download", String(databaseId), "--name", "mutation-report", "--dir", MUTATION_DIR) !== 0) continue;
        host.writeText(`${MUTATION_DIR}/mutation-run.json`, `${JSON.stringify({ commit : headSha, createdAt })}\n`);
        host.print(`Mutation report of run ${databaseId} (${conclusion}) for ${headSha} from ${createdAt}`);
        return true;
    }
    host.print("::warning title=Mutation report::No completed mutation run of main has a report.");
    return false;
}

/**
 * This function throws when no browser job gave its reports. The shared Pages
 * workflow downloads them, and a run with no artifact passes there. The site
 * shows a failed browser job, but a deploy with no browser results is a fault.
 */
export function requireBrowserReports(folders : readonly string[]) : void {
    if (folders.some(name => name.startsWith("reports-"))) return;
    throw new Error(`${BROWSER_REPORTS_DIR} has no folder reports-*. Thus the site would have no results of the browser jobs.`);
}

/** This function throws when the collector left no results. A site with no results must not deploy as a green run. */
export function requireResults(text : string | undefined) : void {
    if (!text) throw new Error(`The collector wrote no ${RESULTS_INDEX}. Thus the site would have no test results.`);
    const { runs } = JSON.parse(text) as { runs? : unknown };
    if (!Array.isArray(runs) || runs.length === 0) throw new Error(`${RESULTS_INDEX} has no runs.`);
}

/** This function builds the site with its test results and its data stamp. It throws when the site must not deploy. */
export function buildSite(host : BuildHost) : void {
    const deploys = host.workflow === DEPLOY_WORKFLOW;
    const must = (command : string, ...args : string[]) : void => {
        const status = host.run(command, ...args);
        if (status !== 0) throw new Error(`${[command, ...args].join(" ")} ended with exit code ${status}.`);
    };
    if (deploys) requireBrowserReports(host.list(BROWSER_REPORTS_DIR));
    must("pnpm", "build");
    if (deploys) downloadMutationReport(host);
    // Failed tests do not stop the site: it shows them
    const status = host.run("pnpm", "results", ...resultsOptions(deploys));
    if (status !== 0) host.print(`::warning title=Test results::pnpm results ended with exit code ${status}. The site shows the failed tests.`);
    requireResults(host.readText(RESULTS_INDEX));
    must("pnpm", "--filter", "@lag/site", "build");
    must("pnpm", "results:stamp");
}
