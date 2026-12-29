import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { describe, expect, it } from "vitest";
import viteConfig from "../vite.config";

const SITE = join(dirname(fileURLToPath(import.meta.url)), "..");

/** The names of domains of vex-domains that the site does not use. The table of each domain has its name as a text. */
const UNUSED_DOMAINS = ["Vec2", "Insets", "NDVector", "Digraph", "Json", "Maybe"];

describe("the color functions in the build", () => {
    it("bring the class Color, and not the tables of the other domains", async () => {
        const treeshake = viteConfig.build?.rollupOptions?.treeshake;
        const result = await build({
            configFile : false,
            logLevel : "silent",
            root : SITE,
            build : {
                write : false,
                minify : false,
                lib : { entry : join(SITE, "src/theme/colors.ts"), formats : ["es"] },
                rollupOptions : treeshake === undefined ? {} : { treeshake },
            },
        });
        const code = [result].flat().flatMap(output => ("output" in output ? output.output : [])).map(file => (file.type === "chunk" ? file.code : "")).join("\n");
        expect(code).toContain("readableOn");
        expect(UNUSED_DOMAINS.filter(name => new RegExp(`name: ["']${name}["']`).test(code))).toEqual([]);
    });
});
