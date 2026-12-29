import { Color } from "@mark1russell7/vex-domains";

/**
 * The theme colors are texts, and the color functions of the home package
 * `@mark1russell7/vex-domains` take a `Color`. These two functions read the
 * texts for the parts that draw on a canvas. The mix, the contrast and the
 * choice of the text color are the functions of the home.
 */

/**
 * The color of `color` with the opacity `alpha` on the background
 * `background`, as an opaque hex color. A legend swatch of a light fill uses
 * it. A color that is not a hex color comes back without a change.
 */
export function swatchColor(color : string, background : string, alpha : number) : string {
    const front = Color.fromHex(color);
    const back = Color.fromHex(background);
    if (!front || !back) return color;
    return back.mix(front, Math.min(1, Math.max(0, alpha))).toHex();
}

/**
 * The candidate with the highest contrast on `fill`, for text on a colored
 * fill. A text that is not a hex color counts as black.
 */
export function textColorOn(fill : string, candidates : readonly string[]) : string {
    const colorOf = (text : string) : Color => Color.fromHex(text) ?? Color.gray(0);
    const colors = candidates.map(colorOf);
    const best = colorOf(fill).readableOn(colors);
    return candidates[colors.indexOf(best)] ?? best.toHex();
}
