/**
 * The routes of the site and the options of the static site plugin of
 * `@mark1russell7/site-pages`. The package writes the files. This file
 * gives the pages, the facts and the design of this site.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import {
    colorTokens,
    headTags,
    homeRoute as templateHomeRoute,
    notFoundHtml,
    ogImageFile,
    resolveSiteUrl,
    sectionLabel,
    siteFonts,
    type HeadOptions,
    type PrerenderBrowser,
    type RouteKind,
    type SiteFacts,
    type StaticRoute,
    type StaticSiteBuild,
    type StaticSiteOptions,
    type StaticSitePages,
} from "@mark1russell7/site-pages";
import { AUTHOR, HOME_HEADING, KEYWORDS, LIBRARY_DESCRIPTION, LICENSE, pageTitle, PUBLISHED_URL, REPOSITORY_URL, SITE_NAME, SITE_TAGLINE } from "../src/app/site";
import { LOADING_SELECTOR, PRERENDER_FLAG } from "../src/lib/readiness";
import { RUN_PAGES } from "../src/results/run-pages";
import { extractFrontmatter } from "./frontmatter";
import { ogCard, ogImageAlt, ogImageHtml } from "./og-image";

/**
 * One page of this site. Each page has a kind and a section. A page of the
 * docs, the research or the thesis is an article. The Open Graph image shows
 * the section above the title.
 */
export type SiteRoute = StaticRoute & {
    readonly kind : RouteKind;
    readonly section : string;
};

/** The pages of the app that have no MDX file, with their titles and descriptions. The components show the same titles. */
export const APP_PAGES : ReadonlyArray<{ path : string; heading : string; description : string }> = [
    {
        path : "playground",
        heading : "Playground",
        description : "Start the lag monitors in your browser, make main-thread load with the buttons, and see the timer drift, "
            + "the blocks that the worker measures, the frame delta and the event durations live.",
    },
    {
        path : "results",
        heading : "Test results",
        description : "The newest results of the lag test program: the tests in each browser, code coverage, mutation scores, "
            + "performance budgets and lag measurements.",
    },
];

async function mdxFiles(dir : string, prefix = "") : Promise<string[]> {
    const entries = await readdir(dir, { withFileTypes : true });
    const files : string[] = [];
    for (const entry of entries) {
        const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.isDirectory()) files.push(...await mdxFiles(path.join(dir, entry.name), relative));
        else if (entry.name.endsWith(".mdx")) files.push(relative);
    }
    return files;
}

/**
 * This function gives the routes of the content pages, as the content
 * registry gives them: "docs/index.mdx" is "docs", and
 * "docs/monitors/drift-lag.mdx" is "docs/monitors/drift-lag". The title is
 * the title in the frontmatter, as the page shows it.
 */
export async function contentRoutes(contentDir : string) : Promise<SiteRoute[]> {
    const routes : SiteRoute[] = [];
    for (const file of await mdxFiles(contentDir)) {
        const meta = extractFrontmatter(await readFile(path.join(contentDir, file), "utf8"));
        const route = file.replace(/\.mdx$/, "").replace(/(^|\/)index$/, "");
        const segments = file.split("/");
        const top = segments[0] ?? "";
        // The first folder in the section, as the sidebar groups the pages: "docs/monitors/drift-lag.mdx" is in "monitors".
        const folder = segments.length > 2 ? segments[1] : undefined;
        const heading = typeof meta["title"] === "string" ? meta["title"].trim() : route;
        routes.push({
            path : route,
            title : pageTitle(heading),
            heading,
            ...(typeof meta["description"] === "string" ? { description : meta["description"] } : {}),
            kind : "article",
            section : sectionLabel(folder ?? top),
            ...(route === top ? { crumb : sectionLabel(top) } : {}),
        });
    }
    return routes.sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * This function gives the routes of the results section for the runs in
 * `index.json` of the results data. Each deploy has new runs, thus the
 * pages of a run are not for search engines.
 */
export function resultsRoutes(index : unknown) : SiteRoute[] {
    const runs = (index as { runs? : Array<{ id? : unknown }> } | null)?.runs ?? [];
    const routes : SiteRoute[] = [];
    for (const run of runs) {
        if (typeof run.id !== "string" || !/^[\w.-]+$/.test(run.id)) continue;
        for (const page of RUN_PAGES) {
            const heading = page.path === "." ? `Run ${run.id}` : `${page.label} of run ${run.id}`;
            routes.push({
                path : page.path === "." ? `results/${run.id}` : `results/${run.id}/${page.path}`,
                title : pageTitle(heading),
                heading,
                description : `Test run ${run.id} of ${SITE_NAME}: ${page.summary}`,
                kind : "page",
                section : "Results",
                noindex : true,
            });
        }
    }
    return routes;
}

/** The routes of the app pages without an MDX file: the playground and the list of test runs. */
export function appRoutes() : SiteRoute[] {
    return APP_PAGES.map(page => ({
        path : page.path,
        title : pageTitle(page.heading),
        heading : page.heading,
        description : page.description,
        kind : "page",
        section : sectionLabel(page.path),
        crumb : sectionLabel(page.path),
    }));
}

/**
 * The route of the home page. The title and the description come from
 * `index.html`, because the home page uses them too.
 */
export function homeRoute(template : string) : SiteRoute {
    return {
        ...templateHomeRoute(template, { fallbackTitle : SITE_NAME, heading : HOME_HEADING }),
        kind : "home",
        section : SITE_NAME,
        crumb : SITE_NAME,
    };
}

/**
 * Every page of the site: the home page, the content pages in path order,
 * the app pages, and the pages of each test run. A new MDX file adds a route.
 */
export async function siteRoutes(template : string, contentDir : string, resultsIndex : unknown) : Promise<SiteRoute[]> {
    return [homeRoute(template), ...await contentRoutes(contentDir), ...appRoutes(), ...resultsRoutes(resultsIndex)];
}

/** The title of the page that GitHub Pages serves for an unknown path. The app shows the same title (refer to `NotFoundPage`). */
export const NOT_FOUND_TITLE = pageTitle("Page not found");

/** The facts about the site and the library for the head tags, with the absolute URL of the site. */
export function siteFacts(siteUrl : string) : SiteFacts {
    return {
        url : siteUrl,
        name : SITE_NAME,
        softwareDescription : LIBRARY_DESCRIPTION,
        repository : REPOSITORY_URL,
        license : LICENSE,
        keywords : KEYWORDS,
        author : AUTHOR,
    };
}

/**
 * The options of the head tags of this site. Each article gets its section
 * and the author of the site in the structured data. The text alternative
 * of each image tells the chart of the image.
 */
export function siteHeadOptions(fallbackDescription : string, images : boolean) : HeadOptions {
    return { fallbackDescription, images, imageAlt : ogImageAlt, articleSection : true, articleAuthor : true };
}

/** This function starts Chromium for the prerender. The error tells how to install Chromium, or how to build without it. */
export async function launchChromium() : Promise<PrerenderBrowser & { close() : Promise<unknown> }> {
    const { chromium } = await import("playwright");
    try {
        return await chromium.launch();
    } catch (error) {
        throw new Error([
            "The site build renders each page in Chromium, but Chromium did not start.",
            "Install it with \"pnpm --filter @lag/site exec playwright install chromium\", or set SITE_PRERENDER=0 to build without prerendered pages.",
            error instanceof Error ? error.message : String(error),
        ].join("\n"));
    }
}

async function readResultsIndex(outDir : string) : Promise<unknown> {
    try {
        return JSON.parse(await readFile(path.join(outDir, "data", "results", "index.json"), "utf8"));
    } catch {
        // No test results in this build: the results section has only its list page.
        return null;
    }
}

/**
 * This function gives the pages of one build: the facts of the site, each
 * route and the color tokens of `src/styles/tokens.css`. It also gives the
 * head tags and the Open Graph images. `SITE_URL` sets the absolute URL of
 * the site.
 */
export async function sitePages(build : StaticSiteBuild) : Promise<StaticSitePages> {
    const site = siteFacts(resolveSiteUrl(build.env["SITE_URL"], PUBLISHED_URL));
    const routes = await siteRoutes(build.template, path.join(build.root, "content"), await readResultsIndex(build.outDir));
    const fallbackDescription = homeRoute(build.template).description ?? SITE_TAGLINE;
    const tokens = colorTokens(await readFile(path.join(build.root, "src", "styles", "tokens.css"), "utf8"));
    return {
        site,
        routes,
        tokens,
        head : (route, { images }) => headTags(route, routes, site, siteHeadOptions(fallbackDescription, images)),
        images : async () => {
            const fonts = await siteFonts(build.root);
            return { jobs : routes.map(route => ({ file : ogImageFile(route), html : ogImageHtml(ogCard(route, site, fallbackDescription), fonts) })) };
        },
    };
}

/**
 * The options of the static site plugin of `@mark1russell7/site-pages`. The
 * plugin writes an HTML file for each page, `404.html`, the Open Graph
 * images, `sitemap.xml` and `robots.txt`. The pages get the prerender flag,
 * thus the live monitors do not start (refer to `src/lib/readiness.ts`).
 */
export const STATIC_SITE : StaticSiteOptions = {
    name : "lag-site:static-site",
    pages : sitePages,
    launch : launchChromium,
    notFound : template => notFoundHtml(template, NOT_FOUND_TITLE),
    // Each worker loads its routes in one page. Each route loads with `page.goto`, thus a new page adds only time.
    prerender : { loadingSelector : LOADING_SELECTOR, prerenderFlag : PRERENDER_FLAG, pagePerRoute : false },
    robots : true,
};
