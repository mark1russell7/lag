import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SITE = join(dirname(fileURLToPath(import.meta.url)), "..");

function sourceFiles(folder : string) : string[] {
    return readdirSync(folder, { withFileTypes : true }).flatMap(entry => {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) return sourceFiles(path);
        return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name) ? [path] : [];
    });
}

/** The functions that have a home package. A copy in this package is a defect: the fix is a change of the home. */
const HOME_FUNCTIONS : readonly { readonly name : string; readonly home : string }[] = [
    { name : "isRecord", home : "@mark1russell7/optional/read" },
    { name : "escapeHtml", home : "@mark1russell7/text" },
    ...["mixColor", "relativeLuminance", "contrastRatio", "readableOn"].map(name => ({ name, home : "@mark1russell7/vex-domains" })),
    ...["extractFrontmatter", "isFrontmatterRequest", "isRawRequest", "mdxFrontmatterPlugin", "collectToc", "rehypeExportToc", "parseFenceMeta", "remarkMermaid", "replaceMermaidFences", "mdxPlugins"]
        .map(name => ({ name, home : "@mark1russell7/site-pages/mdx" })),
    { name : "BROWSER_API", home : "@mark1russell7/site-pages/vite" },
];

describe("the functions that have a home package", () => {
    const files = [...sourceFiles(join(SITE, "build")), ...sourceFiles(join(SITE, "src"))];

    it("finds the source files", () => {
        expect(files.length).toBeGreaterThan(20);
    });

    for (const { name, home } of HOME_FUNCTIONS) {
        it(`${name} is not defined in this package: it comes from ${home}`, () => {
            const definition = new RegExp(`\\b(?:function|const|let)\\s+${name}\\b`);
            const copies = files.filter(file => definition.test(readFileSync(file, "utf8"))).map(file => relative(SITE, file));
            expect(copies).toEqual([]);
        });
    }

    // A copy can have another name. The numbers of WCAG 2 are in each form of the luminance and of the contrast.
    it("no file calculates a luminance: the numbers of WCAG 2 are only in @mark1russell7/vex-domains", () => {
        const copies = files.filter(file => /\b(?:0?\.2126|0?\.7152|0?\.0722|1\.055|0?\.04045|0?\.03928)\b/.test(readFileSync(file, "utf8")));
        expect(copies.map(file => relative(SITE, file))).toEqual([]);
    });
});
