import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { colorTokens, headTags, PRERENDERED_ATTRIBUTE, staticSitePlugin } from "@mark1russell7/site-pages";
import { describe, expect, it } from "vitest";
import { AUTHOR, HOME_HEADING, HOME_TITLE } from "../src/app/site";
import { PRERENDERED_ATTRIBUTE as APP_PRERENDERED_ATTRIBUTE } from "../src/lib/readiness";
import {
    appRoutes,
    contentRoutes,
    homeRoute,
    resultsRoutes,
    siteFacts,
    siteHeadOptions,
    siteRoutes,
    STATIC_SITE,
    type SiteRoute,
} from "./static-routes";

const TEMPLATE = "<!doctype html><html><head><meta name=\"description\" content=\"The site &amp; more.\" /><title>lag: browser main-thread lag</title></head><body><div id=\"root\"></div></body></html>";

const siteDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

async function contentDir() : Promise<string> {
    const dir = await mkdtemp(path.join(tmpdir(), "lag-routes-"));
    await mkdir(path.join(dir, "docs", "monitors"), { recursive : true });
    await mkdir(path.join(dir, "thesis"), { recursive : true });
    await writeFile(path.join(dir, "docs", "index.mdx"), "---\ntitle: Overview\ndescription: The start.\n---\nText");
    await writeFile(path.join(dir, "docs", "monitors", "drift-lag.mdx"), "---\ntitle: DriftLag \n---\nText");
    await writeFile(path.join(dir, "docs", "monitors", "index.mdx"), "---\ntitle: All monitors\n---\nText");
    await writeFile(path.join(dir, "docs", "getting-started.mdx"), "---\ntitle: Quick start\nstatus: draft\n---\nText");
    await writeFile(path.join(dir, "thesis", "index.mdx"), "---\ntitle: Thesis\n---\nText");
    return dir;
}

describe("static routes", () => {
    it("gives the content pages the paths, titles and groups of the content registry, in path order", async () => {
        expect(await contentRoutes(await contentDir())).toEqual([
            { path : "docs", title : "Overview – lag", heading : "Overview", description : "The start.", kind : "article", section : "Docs", crumb : "Docs" },
            { path : "docs/getting-started", title : "Quick start – lag", heading : "Quick start", kind : "article", section : "Docs" },
            { path : "docs/monitors", title : "All monitors – lag", heading : "All monitors", kind : "article", section : "Monitors" },
            { path : "docs/monitors/drift-lag", title : "DriftLag – lag", heading : "DriftLag", kind : "article", section : "Monitors" },
            { path : "thesis", title : "Thesis – lag", heading : "Thesis", kind : "article", section : "Thesis", crumb : "Thesis" },
        ]);
    });

    it("gives the views of each run, with a unique title, and ignores an unsafe run ID", () => {
        const routes = resultsRoutes({ runs : [{ id : "2026-10-08-030051-6cc5ff9" }, { id : "../x" }, { id : 3 }] });
        expect(routes.map(r => r.path)).toEqual([
            "results/2026-10-08-030051-6cc5ff9",
            "results/2026-10-08-030051-6cc5ff9/tests",
            "results/2026-10-08-030051-6cc5ff9/coverage",
            "results/2026-10-08-030051-6cc5ff9/mutation",
            "results/2026-10-08-030051-6cc5ff9/budgets",
            "results/2026-10-08-030051-6cc5ff9/measurements",
        ]);
        expect(routes[0]?.title).toBe("Run 2026-10-08-030051-6cc5ff9 – lag");
        expect(routes[1]?.title).toBe("Tests of run 2026-10-08-030051-6cc5ff9 – lag");
        expect(new Set(routes.map(r => r.title)).size).toBe(routes.length);
        expect(routes.every(r => r.noindex === true && r.kind === "page" && r.description?.startsWith("Test run 2026-10-08-030051-6cc5ff9 of lag: "))).toBe(true);
        expect(resultsRoutes(null)).toEqual([]);
        expect(resultsRoutes({ runs : "no" })).toEqual([]);
    });

    it("gives the playground and the list of runs a title and a description", () => {
        const routes = appRoutes();
        expect(routes.map(r => [r.path, r.title, r.crumb])).toEqual([
            ["playground", "Playground – lag", "Playground"],
            ["results", "Test results – lag", "Results"],
        ]);
        for (const r of routes) expect(r.description?.length ?? 0).toBeGreaterThan(100);
    });

    it("takes the home route from the title and the description of index.html", () => {
        expect(homeRoute(TEMPLATE)).toEqual({
            path : "",
            title : "lag: browser main-thread lag",
            heading : HOME_HEADING,
            description : "The site & more.",
            kind : "home",
            section : "lag",
            crumb : "lag",
        });
    });

    it("lists the home page first, then the content pages, the app pages and the runs", async () => {
        const routes = await siteRoutes(TEMPLATE, await contentDir(), { runs : [{ id : "r1" }] });
        expect(routes.map(r => r.path)).toEqual([
            "",
            "docs",
            "docs/getting-started",
            "docs/monitors",
            "docs/monitors/drift-lag",
            "thesis",
            "playground",
            "results",
            "results/r1",
            "results/r1/tests",
            "results/r1/coverage",
            "results/r1/mutation",
            "results/r1/budgets",
            "results/r1/measurements",
        ]);
    });

    it("has the title of the home page in index.html", async () => {
        const template = await readFile(path.join(siteDir, "index.html"), "utf8");
        expect(homeRoute(template).title).toBe(HOME_TITLE);
        expect(homeRoute(template).description?.length ?? 0).toBeLessThanOrEqual(160);
    });

    // It reads the content of all pages: on a busy machine it took 5.1 s, thus the limit is 20 s
    it("gives each page of the site a unique title and a description of a useful length", async () => {
        const template = await readFile(path.join(siteDir, "index.html"), "utf8");
        const routes = await siteRoutes(template, path.join(siteDir, "content"), null);
        expect(routes.length).toBeGreaterThanOrEqual(50);
        expect(new Set(routes.map(r => r.title)).size).toBe(routes.length);
        for (const r of routes) {
            expect(r.description, r.path).toBeTypeOf("string");
            expect(r.description?.length ?? 0, r.path).toBeGreaterThanOrEqual(70);
            // Search engines show approximately 160 characters. A longer description must still start with the main point.
            expect(r.description?.length ?? 0, r.path).toBeLessThanOrEqual(200);
        }
    }, 20_000);

    // The build writes the page into a temporary folder, thus the test reads the file that GitHub Pages serves.
    it("writes the 404 page with its title and noindex, and no description, with no code of this site", async () => {
        expect(STATIC_SITE.notFound).toBeUndefined();
        const outDir = await mkdtemp(path.join(tmpdir(), "lag-404-"));
        await writeFile(path.join(outDir, "index.html"), TEMPLATE);
        const plugin = staticSitePlugin({ ...STATIC_SITE, env : { SITE_PRERENDER : "0" } });
        plugin.configResolved({ root : siteDir, base : "/lag/", build : { outDir }, logger : { info : () => {}, warn : () => {} } });
        await plugin.writeBundle();
        const html = await readFile(path.join(outDir, "404.html"), "utf8");
        await rm(outDir, { recursive : true, force : true });
        expect(html).toContain("<title>Page not found – lag</title>");
        expect(html).toContain("<meta name=\"robots\" content=\"noindex\" />");
        expect(html).not.toContain("name=\"description\"");
    }, 20_000);
});

describe("static site", () => {
    const site = siteFacts("https://owner.github.io/lag/");
    const drift : SiteRoute = { path : "docs/monitors/drift-lag", title : "DriftLag – lag", heading : "DriftLag", kind : "article", section : "Monitors" };

    it("gives an article its section, the author of the site and the text alternative of its chart", () => {
        const tags = headTags(drift, [drift], site, siteHeadOptions("Fallback.", true));
        expect(tags).toContain("<meta property=\"article:section\" content=\"Monitors\" />");
        expect(tags).toMatch(/<meta property="og:image:alt" content="DriftLag, a page of the lag site\. A chart of main-thread lag[^"]+" \/>/);
        const data = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(tags)?.[1] ?? "{}") as { "@graph" : Array<Record<string, unknown>> };
        expect(data["@graph"][0]).toMatchObject({ "@type" : "TechArticle", articleSection : "Monitors", author : { "@type" : "Person", name : AUTHOR.name, url : AUTHOR.url } });
    });

    it("names no image when the build makes no images", () => {
        const tags = headTags(drift, [drift], site, siteHeadOptions("Fallback.", false));
        expect(tags).not.toContain("og:image");
        expect(tags).toContain("<meta name=\"twitter:card\" content=\"summary\" />");
    });

    it("finds each color of styles/tokens.css one time, with the ink, the mark and the series colors", async () => {
        const tokens = colorTokens(await readFile(path.join(siteDir, "src", "styles", "tokens.css"), "utf8"));
        expect(tokens).toContainEqual(["#151c2e", "--color-ink"]);
        expect(tokens).toContainEqual(["#c2301f", "--color-mark"]);
        expect(tokens).toContainEqual(["#2a78d6", "--series-1"]);
        expect(new Set(tokens.map(([color]) => color)).size).toBe(tokens.length);
    });

    // The app finds the HTML of the build through this attribute (refer to `src/app/prerender-handoff.ts`).
    it("marks a prerendered page with the attribute that the app reads", () => {
        expect(APP_PRERENDERED_ATTRIBUTE).toBe(PRERENDERED_ATTRIBUTE);
    });
});
