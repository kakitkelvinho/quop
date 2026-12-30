"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { navSections } from "@/components/navigation";
import { ModeToggle } from "@/components/mode-toggle";
import { ToolLink } from "@/components/tool-link";

function isActive(pathname: string, href: string) {
  if (href === "/") {
    return pathname === href;
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavItem({
  href,
  label,
  align = "left",
}: {
  href: string;
  label: string;
  /** which edge the hover menu lines up with; right-hand items open leftward */
  align?: "left" | "right";
}) {
  const section = navSections.find((entry) => entry.href === href);
  const pathname = usePathname();
  const links = section?.links ?? [];
  const active = isActive(pathname, href);

  return (
    <div className="group relative flex h-full">
      <Link
        aria-current={active ? "page" : undefined}
        className={`navTab inline-flex h-full items-center justify-center px-4 text-step--2 font-bold uppercase tracking-[0.12em]${
          active ? " is-current" : ""
        }`}
        href={href}
      >
        {label}
      </Link>
      {links.length ? (
        <div className={`navFlyout pointer-events-none absolute ${align === "right" ? "right-0" : "left-0"} top-full z-10 grid min-w-44 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100`}>
          {links.map((link) => (
            // out of the Tab order: the section page lists every tool, so the
            // header is four stops for a keyboard, not fourteen
            <ToolLink
              className="navFlyout__link block px-3 py-2 text-step--1 font-semibold"
              href={link.href}
              key={link.href}
              tabIndex={-1}
            >
              {link.label}
            </ToolLink>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The four sections, in the order they run everywhere: the nav, the
 * homepage's chapters and its cards.
 */
const PRIMARY_NAV = [
  { href: "/builder", label: "builder" },
  { href: "/notes", label: "notes" },
  { href: "/plotters", label: "plotters" },
  { href: "/calculators", label: "calculators" },
];

function MenuIcon({ open }: { open: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5">
      <g stroke="currentColor" strokeLinecap="square" strokeWidth="1.8">
        {open ? (
          <>
            <path d="m6 6 12 12" />
            <path d="M18 6 6 18" />
          </>
        ) : (
          <>
            <path d="M4 7h16" />
            <path d="M4 12h16" />
            <path d="M4 17h16" />
          </>
        )}
      </g>
    </svg>
  );
}

/**
 * Phones get the wordmark and a menu button; the sheet lists every section
 * with its pages spelled out, since the desktop hover submenus don't exist
 * on touch.
 */
function MobileNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open]);

  return (
    <nav
      className="relative border-b border-[var(--border)] bg-[var(--surface)] backdrop-blur-[14px] md:hidden"
      aria-label="Primary"
    >
      <div className="flex h-14 items-stretch justify-between px-2">
        <Link
          className="navTab navTab--wordmark inline-flex h-full items-center px-3 text-step--1 font-bold uppercase tracking-[0.2em]"
          href="/"
          onClick={() => setOpen(false)}
        >
          QUOP
        </Link>
        <div className="flex items-stretch">
          <ModeToggle />
          <button
            className={`navTab inline-flex h-full items-center gap-2 px-3 text-step--2 font-bold uppercase tracking-[0.12em]${
              open ? " is-current" : ""
            }`}
            type="button"
            aria-expanded={open}
            aria-controls="mobile-nav-sheet"
            onClick={() => setOpen((value) => !value)}
          >
            Menu
            <MenuIcon open={open} />
          </button>
        </div>
      </div>

      {open ? (
        <div
          className="absolute inset-x-0 top-full max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-b border-[var(--border)] bg-[var(--background)] px-2 pb-3"
          id="mobile-nav-sheet"
        >
          {PRIMARY_NAV.map((item) => {
            const links =
              navSections.find((entry) => entry.href === item.href)?.links ?? [];
            const active = isActive(pathname, item.href);
            return (
              <div className="border-t border-[var(--border)] py-1 first:border-t-0" key={item.href}>
                <Link
                  aria-current={active ? "page" : undefined}
                  className={`navTab navTab--wordmark flex min-h-[var(--touch-target)] items-center px-3 text-step--2 font-bold uppercase tracking-[0.12em]${
                    active ? " is-current" : ""
                  }`}
                  href={item.href}
                  onClick={() => setOpen(false)}
                >
                  {item.label}
                </Link>
                {links.map((link) => (
                  <ToolLink
                    aria-current={pathname === link.href ? "page" : undefined}
                    className={`navTab flex min-h-[var(--touch-target)] items-center pl-6 pr-3 text-step--1 font-semibold${
                      pathname === link.href ? " is-current" : ""
                    }`}
                    href={link.href}
                    key={link.href}
                    onClick={() => setOpen(false)}
                  >
                    {link.label}
                  </ToolLink>
                ))}
              </div>
            );
          })}
        </div>
      ) : null}
    </nav>
  );
}

export function AppShell({
  children,
  footer,
}: {
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const pathname = usePathname();
  const isBuilderRoute = ["/builder/tabletop", "/builder/thinfilm", "/builder/slides"].some((tool) => pathname.startsWith(tool));

  return (
    <div className="min-h-screen">
      {isBuilderRoute ? null : (
        <a className="skipLink" href="#main">
          Skip to content
        </a>
      )}
      {/* The builder is a full-window workspace with its own way back. */}
      {isBuilderRoute ? null : (
        <header className="sticky top-0 z-40">
          <MobileNav />
          <nav
            className="hidden h-16 w-full grid-cols-[1fr_auto_1fr] items-stretch md:grid gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-12 backdrop-blur-[14px]"
            aria-label="Primary"
          >
            <div className="flex items-stretch gap-1">
              <NavItem href="/builder" label="builder" />
              <NavItem href="/notes" label="notes" />
            </div>

            <Link
              className="navTab navTab--wordmark inline-flex h-full items-center justify-center px-4 text-step--1 font-bold uppercase tracking-[0.2em]"
              href="/"
            >
              QUOP
            </Link>

            <div className="flex items-stretch justify-end gap-1">
              <NavItem href="/plotters" label="plotters" align="right" />
              <NavItem href="/calculators" label="calculators" align="right" />
              <ModeToggle />
            </div>
          </nav>
        </header>
      )}

      <main
        id="main"
        tabIndex={-1}
        className={
          isBuilderRoute
            ? "builderMain"
            : "mx-auto w-full max-w-6xl px-4 pb-16 pt-8 sm:px-6"
        }
      >
        {children}
      </main>

      {isBuilderRoute ? null : footer}
    </div>
  );
}
