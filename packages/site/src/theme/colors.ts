/**
 * The color functions of the parts that draw on a canvas. The theme colors
 * come from the React kit of site-pages (`readThemeColors`,
 * `useThemeColors`). These functions mix two colors, and find the text
 * color with the highest contrast on a fill.
 */

function parseHex(color : string) : [number, number, number] | undefined {
    const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
    if (!match) return undefined;
    const hex = match[1]!.length === 3 ? [...match[1]!].map(digit => digit + digit).join("") : match[1]!;
    return [0, 2, 4].map(index => Number.parseInt(hex.slice(index, index + 2), 16)) as [number, number, number];
}

/**
 * The color of `color` with the opacity `alpha` on the background
 * `background`, as an opaque hex color. A legend swatch of a light fill uses
 * it. A color that is not a hex color comes back without a change.
 */
export function mixColor(color : string, background : string, alpha : number) : string {
    const front = parseHex(color);
    const back = parseHex(background);
    if (!front || !back) return color;
    const weight = Math.min(1, Math.max(0, alpha));
    return `#${front.map((value, index) => Math.round(value * weight + back[index]! * (1 - weight)).toString(16).padStart(2, "0")).join("")}`;
}

function channel(value : number) : number {
    const scaled = value / 255;
    return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
}

/** The relative luminance of a hex color (WCAG 2), or undefined for a color that is not a hex color. */
export function relativeLuminance(color : string) : number | undefined {
    const rgb = parseHex(color);
    if (!rgb) return undefined;
    return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
}

/** The contrast ratio of two hex colors (WCAG 2), from 1 to 21. */
export function contrastRatio(a : string, b : string) : number {
    const first = relativeLuminance(a) ?? 0;
    const second = relativeLuminance(b) ?? 0;
    return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

/** The candidate with the highest contrast on `background`, for text on a colored fill. */
export function readableOn(background : string, candidates : readonly string[]) : string {
    return candidates.reduce((best, candidate) => (contrastRatio(candidate, background) > contrastRatio(best, background) ? candidate : best), candidates[0] ?? "#000000");
}
