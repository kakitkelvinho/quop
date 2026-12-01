import { ThinFilmBuilder } from "@/components/builder/thin-film/thin-film-builder";
import { toolMetadata } from "@/components/tool-intro";

export const metadata = toolMetadata("/builder/thin-film");

export default function ThinFilmPage() {
  return <ThinFilmBuilder />;
}
