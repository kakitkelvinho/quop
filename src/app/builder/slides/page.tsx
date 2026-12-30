import type { Metadata } from "next";

import SlidesTool from "@/components/builder/slides-tool";

import "../tabletop/builder-theme-space.css";
import "../tabletop/builder-theme-blueprint.css";
import "../tabletop/touch.css";
import "../tabletop/tablet.css";
import "../tabletop/glass.css";
import "./slides.css";

export const metadata: Metadata = {
  title: "Slides",
  description: "Turn a Tabletop setup into a talk in the browser: save a view of the table for each slide, put text on it, and present it from a laptop or a phone.",
};

export default function SlidesPage() {
  return (
    <section className="builderPage">
      <h1 className="sr-only">Slides</h1>
      <SlidesTool />
    </section>
  );
}
