import { BROWSER_API } from "@mark1russell7/site-pages/vite";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config";

export default mergeConfig(viteConfig, defineConfig({
    test : {
        projects : [
            {
                extends : true,
                test : {
                    name : "node",
                    environment : "node",
                    include : ["build/**/*.test.ts", "src/**/*.test.{ts,tsx}"],
                    exclude : ["**/node_modules/**", "**/*.browser.test.{ts,tsx}"],
                },
            },
            {
                extends : true,
                test : {
                    name : "browser",
                    include : ["src/**/*.browser.test.{ts,tsx}"],
                    testTimeout : 60_000,
                    browser : {
                        enabled : true,
                        headless : true,
                        provider : playwright(),
                        // Vite takes the first free port from this one up (refer to BROWSER_API of @mark1russell7/site-pages/vite)
                        api : BROWSER_API,
                        instances : [{ browser : "chromium" }],
                    },
                },
            },
        ],
    },
}));
