import type { Metadata } from "next";

import { navSections } from "@/components/navigation";
import { ToolIndex } from "@/components/tool-index";

const notes = navSections.find((section) => section.href === "/notes");

export const metadata: Metadata = { title: "Notes" };

export default function NotesPage() {
  return (
    <section className="pageSection">
      <h1>Notes</h1>
      <ToolIndex links={notes?.links ?? []} />
    </section>
  );
}
