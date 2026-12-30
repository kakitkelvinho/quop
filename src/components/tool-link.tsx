"use client";

import Link from "next/link";
import { useState, type ComponentProps } from "react";

/** Tools whose scripts are too heavy to fetch for everyone who merely sees a link to them. */
const HEAVY_TOOLS: readonly string[] = ["/builder/tabletop", "/builder/slides"];

/** A Link to a tool. A heavy tool's scripts are fetched once the link is pointed at, touched or focused, not when it scrolls into view. */
export function ToolLink({ href, ...props }: Omit<ComponentProps<typeof Link>, "href" | "prefetch" | "onPointerEnter" | "onFocus"> & { href: string }) {
  const [wanted, setWanted] = useState(false);
  const want = () => setWanted(true);
  return (
    <Link
      {...props}
      href={href}
      prefetch={wanted || !HEAVY_TOOLS.includes(href) ? null : false}
      onPointerEnter={want}
      onFocus={want}
    />
  );
}
