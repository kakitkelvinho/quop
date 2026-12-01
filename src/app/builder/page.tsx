import type { Metadata } from "next";

import { navSections } from "@/components/navigation";
import { ToolIndex } from "@/components/tool-index";

const builder = navSections.find((section) => section.href === "/builder");

export const metadata: Metadata = { title: "Builder" };

export default function BuilderPage() {
  return (
    <section className="pageSection">
      <h1>Builder</h1>
      <ToolIndex links={builder?.links ?? []} />
    </section>
  );
}
