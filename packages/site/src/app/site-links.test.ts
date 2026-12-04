import { describe, expect, it } from "vitest";
import { sitePathOf } from "./site-links";

describe("sitePathOf", () => {
    // The build writes x.html and x/index.html, so a page can open at /docs/x/. The sidebar compares exact paths.
    it("removes each slash at the end of the path, so that the sidebar marks the page", () => {
        expect(sitePathOf("/docs/concepts/marks/")).toBe("/docs/concepts/marks");
        expect(sitePathOf("/docs//")).toBe("/docs");
        expect(sitePathOf("/docs/concepts/marks")).toBe("/docs/concepts/marks");
    });

    it("keeps the root path", () => {
        expect(sitePathOf("/")).toBe("/");
        expect(sitePathOf("//")).toBe("/");
        expect(sitePathOf("")).toBe("/");
    });
});
