import "./global.css";
import {
    Callout,
    createContentRegistry,
    SectionSidebar,
    SiteLinkProvider,
    Tab,
    Tabs,
    ThemeToggle,
} from "@mark1russell7/site-pages/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT? : boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The stylesheet of the React kit has no cascade layer, and the element rules of the site are in the layer base. A class
// rule of the site with the same specificity as the kit wins, because it comes after the kit. These probes find a site rule
// that breaks a part of the kit. The path has a slash at the end, as the router gives it for x/index.html.

const registry = createContentRegistry([
    { key : "../../content/docs/index.mdx", frontmatter : { title : "Overview", order : 1 }, load : () => Promise.resolve({}) },
    { key : "../../content/docs/start.mdx", frontmatter : { title : "Start", order : 2 }, load : () => Promise.resolve({}) },
], { sourceRoot : "content" });

let container : HTMLDivElement;
let root : Root;

beforeEach(() => {
    container = document.createElement("div");
    container.style.width = "1000px";
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(
        <SiteLinkProvider path="/docs/start/">
            <ThemeToggle />
            <SectionSidebar label="Docs" items={registry.sidebar("docs")} />
            <div className="prose">
                <Callout title="Probe">
                    <h2>First</h2>
                    <p>Last</p>
                </Callout>
                <Tabs label="Probe">
                    <Tab label="One"><p>Only</p></Tab>
                </Tabs>
            </div>
        </SiteLinkProvider>,
    ));
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
});

function style(selector : string) : CSSStyleDeclaration {
    const element = container.querySelector(selector);
    if (!element) throw new Error(`no element ${selector}`);
    return getComputedStyle(element);
}

/** The computed value of a color token, as the browser gives a color. */
function tokenColor(name : string) : string {
    const probe = document.createElement("span");
    probe.style.color = `var(${name})`;
    container.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
}

describe("the parts of the React kit under the site styles", () => {
    it("keeps the link styles of the sidebar", () => {
        const link = style(".sp-sidebar__link:not([aria-current])");
        expect(link.textDecorationLine).toBe("none");
        expect(link.color).toBe(tokenColor("--color-ink-secondary"));
        expect(style(".sp-sidebar__link[aria-current='page']").fontWeight).toBe("700");
    });

    it("keeps the button styles of the theme toggle and the tabs", () => {
        expect(style(".sp-theme-toggle").color).toBe(tokenColor("--color-ink-secondary"));
        expect(style(".sp-tabs__tab[aria-selected='true']").color).toBe(tokenColor("--color-ink"));
    });

    it("removes the outer margins of the content of a callout and a tab panel in prose", () => {
        expect(style(".sp-callout__content > :first-child").marginTop).toBe("0px");
        expect(style(".sp-callout__content > :last-child").marginBottom).toBe("0px");
        expect(style(".sp-tabs__panel > :last-child").marginBottom).toBe("0px");
    });
});
