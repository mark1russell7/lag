import { SiteLinkProvider, type SiteLinkProps } from "@mark1russell7/site-pages/react";
import type { ReactNode } from "react";
import { Link, useLocation } from "react-router";

/**
 * This function gives the path of a page without a slash at the end. The
 * build writes each page as `x/index.html` too, so the router can give
 * `/docs/x/`. The sidebar of the React kit compares the path of each page to
 * this path.
 */
export function sitePathOf(pathname : string) : string {
    const trimmed = pathname.replace(/\/+$/, "");
    return trimmed === "" ? "/" : trimmed;
}

/** This component is a router link for the parts of the React kit of site-pages. */
function RouterLink({ href, ...rest } : SiteLinkProps) {
    return <Link to={href} {...rest} />;
}

/** This component gives the router links and the path of the page to the parts of the React kit. */
export function RouterSiteLinks({ children } : { children : ReactNode }) {
    const { pathname } = useLocation();
    return <SiteLinkProvider link={RouterLink} path={sitePathOf(pathname)}>{children}</SiteLinkProvider>;
}
