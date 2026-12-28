import { ThinFilmBuilder } from "@/components/builder/thin-film/thin-film-builder";
import { toolMetadata } from "@/components/tool-intro";

import "./thinfilm.css";
import "../tabletop/builder-theme-space.css";
import "../tabletop/builder-theme-blueprint.css";
import "../tabletop/glass.css";

export const metadata = toolMetadata("/builder/thinfilm");

export default function ThinFilmPage() {
  return <ThinFilmBuilder />;
}
