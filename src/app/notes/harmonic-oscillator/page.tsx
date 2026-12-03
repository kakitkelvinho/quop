import { readFileSync } from "node:fs";
import path from "node:path";

import type { Metadata } from "next";

import { HarmonicOscillator } from "@/components/notes/harmonic-oscillator/harmonic-oscillator";
import { renderMarkdown } from "@/lib/notes/render-markdown";

import "./harmonic-oscillator.css";

export const metadata: Metadata = { title: "Harmonic oscillator" };

export default function HarmonicOscillatorPage() {
  const source = readFileSync(path.join(process.cwd(), "src/app/notes/harmonic-oscillator/derivation.md"), "utf8");
  return <HarmonicOscillator derivationHtml={renderMarkdown(source)} />;
}
