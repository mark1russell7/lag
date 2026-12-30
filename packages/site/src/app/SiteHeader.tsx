import { ThemeToggle } from "@mark1russell7/site-pages/react";
import { classNames } from "@mark1russell7/text/class-names";
import { useEffect, useId, useState } from "react";
import { NavLink, useLocation } from "react-router";
import { BrandMark } from "./BrandMark";
import { useSections } from "./SectionsContext";
import { SITE_NAME } from "./site";
import styles from "./SiteHeader.module.css";

/** The site header. The shared site bar (`site-bar` in `.github/site.json`) has the link to the home. The header has the name, the main navigation (from the section list) and the theme button. */
export function SiteHeader() {
    // The site bar has the link to the home
    const sections = useSections().filter(section => section.path !== "/");
    const [open, setOpen] = useState(false);
    const listId = useId();
    const { pathname } = useLocation();

    useEffect(() => { setOpen(false); }, [pathname]);

    return (
        <header className={styles["header"]}>
            <div className={styles["inner"]}>
                <span className={styles["brand"]}>
                    <BrandMark />
                    <span>{SITE_NAME}</span>
                </span>
                <nav className={styles["nav"]} aria-label="Main">
                    <button
                        type="button"
                        className={styles["menuButton"]}
                        aria-expanded={open}
                        aria-controls={listId}
                        onClick={() => setOpen(value => !value)}
                    >
                        {open ? "Close the menu" : "Menu"}
                    </button>
                    <ul id={listId} className={styles["list"]} data-open={open ? "true" : undefined}>
                        {sections.map(section => (
                            <li key={section.id}>
                                <NavLink to={section.path} className={classNames(styles["link"])}>
                                    {section.label}
                                </NavLink>
                            </li>
                        ))}
                    </ul>
                </nav>
                <div className={styles["tools"]}>
                    <ThemeToggle />
                </div>
            </div>
        </header>
    );
}
