import { fontPreloadPlugin, normalizeBase, staticSitePlugin } from "@mark1russell7/site-pages";
import { mdxFrontmatterPlugin } from "@mark1russell7/site-pages/mdx";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { mdxPlugin } from "./build/mdx-plugin";
import { STATIC_SITE } from "./build/static-routes";

export default defineConfig({
    // Set SITE_BASE to deploy below a path, as GitHub Pages does: SITE_BASE=lag
    // gives /lag/. (Git Bash on Windows changes "/lag" into a Windows path, so
    // there use the form without slashes.) SITE_URL gives the absolute address
    // for the canonical links, Open Graph and the sitemap. The build renders
    // each page in Chromium; SITE_PRERENDER=0 builds without Chromium.
    base : normalizeBase(process.env["SITE_BASE"]),
    plugins : [
        mdxFrontmatterPlugin(),
        mdxPlugin(),
        react({ include : /\.(mdx|js|jsx|ts|tsx)$/ }),
        fontPreloadPlugin({ name : "lag-site:font-preload" }),
        staticSitePlugin(STATIC_SITE),
    ],
    worker : {
        format : "es",
    },
    optimizeDeps : {
        // Pre-bundle the large libraries that load lazily, so the dev server
        // (and Vitest browser mode) does not reload the page when they load.
        include : [
            "react",
            "react-dom",
            "react-dom/client",
            "react-router",
            "react-router/dom",
            "@observablehq/plot",
            "@xyflow/react",
            "mermaid",
            // A dependency of @mark1russell7/lag, which the site imports as source
            "@mark1russell7/lag > page-lifecycle-tracker",
        ],
    },
    build : {
        target : "es2022",
        // Mermaid is large; it loads only on pages that show a diagram.
        chunkSizeWarningLimit : 1500,
        // The site uses only the class Color of vex-domains. The tables of the other domains have no use here, and
        // Rollup removes them only when it knows that the call that makes a table has no side effect.
        rollupOptions : { treeshake : { manualPureFunctions : ["defineDomain"] } },
    },
});
