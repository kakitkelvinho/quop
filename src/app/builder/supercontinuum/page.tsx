import { SupercontinuumTool } from "@/components/builder/supercontinuum/supercontinuum-tool";
import { toolMetadata } from "@/components/tool-intro";

import "./supercontinuum.css";

export const metadata = toolMetadata("/builder/supercontinuum");

export default function SupercontinuumPage() {
  return <SupercontinuumTool />;
}
