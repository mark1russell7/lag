import { Color } from "@mark1russell7/vex-domains";
import { describe, expect, it } from "vitest";
import { swatchColor, textColorOn } from "./colors";

/**
 * The colors that the session timeline calculates, for the two themes of
 * tokens.css. The values are a record of the color functions that this
 * package had before the functions of `Color` replaced them.
 */
const RECORDED = {
    light : {
        surface : "#ffffff", ink : "#151c2e", page : "#f5f6f9", mark : "#c2301f",
        longFrame : "#f3d6d2", stall : "#e4a29a",
        textOn : {
            "#c2301f" : "#ffffff",
            "#5f6880" : "#ffffff",
            "#2a78d6" : "#ffffff",
            "#eb6834" : "#151c2e",
            "#1baf7a" : "#151c2e",
            "#eda100" : "#151c2e",
            "#e87ba4" : "#151c2e",
            "#008300" : "#ffffff",
            "#4a3aa7" : "#ffffff",
            "#e34948" : "#151c2e",
            "#0ca30c" : "#151c2e",
            "#fab219" : "#151c2e",
            "#d03b3b" : "#ffffff",
        },
    },
    dark : {
        surface : "#151a2b", ink : "#e6e9f3", page : "#0e1220", mark : "#ff7b6b",
        longFrame : "#442d38", stall : "#7e4648",
        textOn : {
            "#ff7b6b" : "#0e1220",
            "#949cb3" : "#0e1220",
            "#3987e5" : "#0e1220",
            "#d95926" : "#0e1220",
            "#199e70" : "#0e1220",
            "#c98500" : "#0e1220",
            "#d55181" : "#0e1220",
            "#008300" : "#ffffff",
            "#9085e9" : "#0e1220",
            "#e66767" : "#0e1220",
            "#0ca30c" : "#0e1220",
            "#fab219" : "#0e1220",
            "#d03b3b" : "#ffffff",
        },
    },
} as const;

describe("the calculated colors of the two themes", () => {
    for (const [name, theme] of Object.entries(RECORDED)) {
        it(`gives the recorded swatches of the ${name} theme`, () => {
            expect(swatchColor(theme.mark, theme.surface, 0.2)).toBe(theme.longFrame);
            expect(swatchColor(theme.mark, theme.surface, 0.45)).toBe(theme.stall);
        });

        it(`gives the recorded text color on each fill of the ${name} theme`, () => {
            const now = Object.fromEntries(Object.keys(theme.textOn).map(fill => [fill, textColorOn(fill, ["#ffffff", theme.ink, theme.page])]));
            expect(now).toEqual(theme.textOn);
        });
    }
});

describe("swatchColor", () => {
    it("puts a color with an opacity on a background, as an opaque color", () => {
        expect(swatchColor("#ff0000", "#ffffff", 0.2)).toBe("#ffcccc");
        expect(swatchColor("#000", "#fff", 1)).toBe("#000000");
        expect(swatchColor("#123456", "#abcdef", 0)).toBe("#abcdef");
        expect(swatchColor("#ff0000", "#ffffff", 3)).toBe("#ff0000");
    });

    it("gives a color that is not a hex color without a change", () => {
        expect(swatchColor("rgb(1, 2, 3)", "#ffffff", 0.5)).toBe("rgb(1, 2, 3)");
        expect(swatchColor("#ff0000", "transparent", 0.5)).toBe("#ff0000");
    });

    // The two opacities of the site are 1/5 and 9/20, so whole numbers give the exact result, and a half rounds up.
    // Each channel is independent, so these gray colors examine each color of a theme.
    it("rounds each pair of channels exactly, for the two opacities of the site", () => {
        const wrong : string[] = [];
        for (const [part, whole] of [[4, 20], [9, 20]] as const) {
            for (let front = 0; front < 256; front++) {
                for (let back = 0; back < 256; back++) {
                    const channel = Math.floor((part * front + (whole - part) * back + whole / 2) / whole);
                    const mixed = swatchColor(Color.gray(front).toHex(), Color.gray(back).toHex(), part / whole);
                    if (mixed !== Color.gray(channel).toHex()) wrong.push(`${String(front)} on ${String(back)} at ${String(part / whole)}: ${mixed}`);
                }
            }
        }
        expect(wrong).toEqual([]);
    });
});

describe("textColorOn", () => {
    it("calculates the relative luminance and the contrast ratio of WCAG 2 with the home", () => {
        expect(Color.fromHex("#ffffff")?.relativeLuminance()).toBeCloseTo(1);
        expect(Color.fromHex("#000")?.relativeLuminance()).toBe(0);
        expect(Color.fromHex("red")).toBeUndefined();
        expect(Color.gray(255).contrast(Color.gray(0))).toBeCloseTo(21);
        expect(Color.gray(119).contrast(Color.gray(119))).toBeCloseTo(1);
    });

    it("selects the text color with the higher contrast on a fill", () => {
        // White text on the dark red of the light theme, and dark text on the light red of the dark theme
        expect(textColorOn("#c2301f", ["#ffffff", "#151c2e"])).toBe("#ffffff");
        expect(textColorOn("#ff7b6b", ["#ffffff", "#0e1220"])).toBe("#0e1220");
    });

    it("gives a candidate as it is written, and black with no candidate", () => {
        expect(textColorOn("#000", ["#FFF", "#111111"])).toBe("#FFF");
        expect(textColorOn("#ffffff", ["#eeeeee", "black"])).toBe("black");
        expect(textColorOn("#ffffff", [])).toBe("#000000");
    });
});
