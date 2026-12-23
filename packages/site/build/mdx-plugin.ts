import { mdxPagePlugin, rehypeExportToc, remarkMermaid } from "@mark1russell7/site-pages/mdx";
import mdx from "@mdx-js/rollup";
import rehypeAutolinkHeadings from "rehype-autolink-headings";
import rehypeSlug from "rehype-slug";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMdxFrontmatter from "remark-mdx-frontmatter";

/**
 * This plugin compiles `.mdx` pages. Each page module exports:
 * - `default`: the page component
 * - `frontmatter`: the YAML frontmatter
 * - `toc`: the `h2` and `h3` headings
 *
 * This file gives only the compiler of this site. The plugin around it is
 * `mdxPagePlugin` of `@mark1russell7/site-pages`. It skips
 * `page.mdx?frontmatter` requests, which `mdxFrontmatterPlugin` serves.
 * It also skips `?raw` requests: their module is the text of the file, for
 * example the README of the package on the home page.
 */
export function mdxPlugin() : ReturnType<typeof mdxPagePlugin> {
    return mdxPagePlugin(mdx({
        remarkPlugins : [
            remarkFrontmatter,
            [remarkMdxFrontmatter, { name : "frontmatter" }],
            remarkGfm,
            remarkMermaid,
        ],
        rehypePlugins : [
            rehypeSlug,
            rehypeExportToc,
            [rehypeAutolinkHeadings, { behavior : "wrap", properties : { className : ["heading-anchor"] } }],
        ],
    }));
}
