import { isRawRequest } from "@mark1russell7/site-pages/mdx";
import { describe, expect, it } from "vitest";
import { mdxPlugin } from "./mdx-plugin";

describe("isRawRequest", () => {
    it("finds the import of the text of a file", () => {
        expect(isRawRequest("/repo/packages/lag/README.md?raw")).toBe(true);
        expect(isRawRequest("/repo/a.md?import&raw")).toBe(true);
        expect(isRawRequest("/repo/a.md?raw&v=1")).toBe(true);
    });

    it("does not find a page or another query", () => {
        expect(isRawRequest("/repo/content/docs/index.mdx")).toBe(false);
        expect(isRawRequest("/repo/content/docs/index.mdx?frontmatter")).toBe(false);
        expect(isRawRequest("/repo/rawdata.mdx")).toBe(false);
        expect(isRawRequest("/repo/a.mdx?rawness")).toBe(false);
    });
});

describe("mdxPlugin", () => {
    it("compiles a page with its frontmatter, its table of contents and its diagram, and leaves the text of a file alone", async () => {
        const source = "---\ntitle: T\n---\n\n## The start\n\n```mermaid\ngraph TD\n```\n";
        const transform = mdxPlugin().transform as (code : string, id : string) => Promise<{ code : string } | undefined>;
        const code = (await transform(source, "/repo/content/a.mdx"))?.code ?? "";
        expect(code).toContain("export const frontmatter = {");
        expect(code).toMatch(/export const toc = \[\{\s*"?id"?: "the-start"/);
        expect(code).toContain("chart: \"graph TD\"");
        expect(code).toContain("className: \"heading-anchor\"");
        expect(await transform(source, "/repo/content/a.mdx?raw")).toBeUndefined();
        expect(await transform(source, "/repo/content/a.mdx?frontmatter")).toBeUndefined();
    });
});
