import "katex/dist/katex.min.css";
import katex from "katex";

/** A short formula set in KaTeX, the same typesetting the calculators' formula sheets use. */
export function Tex({ source }: { source: string }) {
  return <span className="thinFilmTex" dangerouslySetInnerHTML={{ __html: katex.renderToString(source, { throwOnError: true, output: "htmlAndMathml" }) }} />;
}
