"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { BEAM_SIZE_RANGE } from "@/components/builder/beam-drawing";
import type { BuilderHudProps } from "@/components/builder/builder-hud-props";
import { Icon, type IconName } from "@/components/builder/builder-icons";
import { FINE_GRID_MM, GRID_SIZE_MM } from "@/components/builder/builder-constants";
import { cameraOrientation, looksStraightDown, subscribeCameraOrientation } from "@/components/builder/camera-orientation";
import { FRAME_MIN_CORNERS } from "@/components/builder/frame-drawing";
import { GROUP_MIN_PARTS } from "@/components/builder/group-mode";
import { SliderField } from "@/components/builder/inspector-fields";
import { KEY_SCHEME_OPTIONS, type KeyScheme } from "@/components/builder/keys-scheme";
import { nudgeButtons } from "@/components/builder/nudge-pad";
import { BRIGHTNESS_RANGE } from "@/components/builder/scene-theme";
import { traceRoutes } from "@/components/builder/trace-routes";
import {
  AIMED_DETECTORS, beamDisplayName, componentById, componentDisplayName, CONNECTION_KIND_IDS, CONNECTION_KINDS, type ConnectionKind,
  frameDisplayName, LABEL_SCALE_RANGE,
} from "@/components/builder/types";
import { useBubbleDismiss } from "@/components/builder/use-bubble-dismiss";
import { SITE_THEME_NAMES, SITE_THEMES, useTheme, type SiteTheme } from "@/components/site-theme";

// The pieces the phone's controls (phone-hud.tsx) and the tablet's (tablet-hud.tsx) share.

const mm = (value: number) => `${Number(value.toFixed(1))}`.replace("-", "−");

export function Act({
  icon,
  label,
  onClick,
  disabled,
  tone,
  guide,
  badge,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  tone?: "main" | "danger";
  guide?: string;
  /** a count of things to look at, read out after the label */
  badge?: { count: number; noun: string };
}) {
  return (
    <button
      type="button"
      className={`touchAct${tone ? ` is-${tone}` : ""}`}
      aria-label={badge?.count ? `${label}, ${badge.count} ${badge.noun}${badge.count === 1 ? "" : "s"}` : undefined}
      disabled={disabled}
      data-guide={guide}
      onClick={onClick}
    >
      <Icon name={icon} size={24} />
      <span>{label}</span>
      {badge?.count ? <span className="touchAct__badge" aria-hidden="true">{badge.count}</span> : null}
    </button>
  );
}

export function Head({ title, detail, children }: { title: string; detail?: string; children?: ReactNode }) {
  return (
    <div className="touchHead">
      <div className="touchHead__title">
        <h2>{title}</h2>
        {detail ? <span className="touchHead__detail">{detail}</span> : null}
      </div>
      <span className="touchHead__buttons">{children}</span>
    </div>
  );
}

export function TextButton({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="touchText" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

/** A sheet's scrolling rows, in two columns on a phone held sideways. The columns are a box of their own: in one of limited height they would run off to the right. */
export function Rows({ children }: { children: ReactNode }) {
  return (
    <div className="touchList">
      <div className="touchColumns">{children}</div>
    </div>
  );
}

function SwitchRow({ label, on, onToggle }: { label: string; on: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="touchRow" onClick={onToggle}>
      <span>{label}</span>
      <span className="touchSwitch" aria-hidden="true" />
    </button>
  );
}

/** Four arrows that point the way each step goes in the view as it is turned now, and the size of a step. */
export function NudgePad({ onNudge }: { onNudge: (dxMm: number, dzMm: number) => void }) {
  const [stepMm, setStepMm] = useState(GRID_SIZE_MM);
  const camera = useSyncExternalStore(subscribeCameraOrientation, cameraOrientation, cameraOrientation);
  return (
    <div className="touchPad">
      {nudgeButtons(camera).map(({ label, dx, dz, arrowDeg }) => (
        <button key={label} type="button" aria-label={`Nudge ${label}`} onClick={() => onNudge(dx * stepMm, dz * stepMm)}>
          <span style={{ transform: `rotate(${arrowDeg}deg)` }}><Icon name="arrow" size={20} /></span>
          {label}
        </button>
      ))}
      <div className="touchPad__steps" role="group" aria-label="Step">
        {[GRID_SIZE_MM, FINE_GRID_MM].map((size) => (
          <button key={size} type="button" aria-pressed={size === stepMm} onClick={() => setStepMm(size)}>
            {size} mm
          </button>
        ))}
      </div>
    </div>
  );
}

/** Each detector and how far the brightest light that ends on it has come from its laser. */
function DetectorRows({ components, trace, beams, onSelectComponent }: Pick<BuilderHudProps, "components" | "trace" | "beams" | "onSelectComponent">) {
  const detectors = components.filter((part) => AIMED_DETECTORS.has(part.type));
  if (!detectors.length) return null;
  const routes = traceRoutes(trace, beams);
  return (
    <section aria-label="Detectors">
      <h3>Detectors</h3>
      {detectors.map((detector) => {
        const arriving = routes.filter((route) => route.endId === detector.id).sort((a, b) => b.power - a.power);
        return (
          <button key={detector.id} type="button" className="touchRow" onClick={() => onSelectComponent(detector.id)}>
            <span>{componentDisplayName(detector)}</span>
            <span className="touchRow__value">
              {arriving.length ? `${Math.round(arriving[0].lengthMm)} mm${arriving.length > 1 ? ` · ${arriving.length} paths` : ""}` : "no light"}
            </span>
          </button>
        );
      })}
    </section>
  );
}

/** The Light sheet: the lasers and the traced light, what the setup's upgrade changed, and the detectors. */
export function LightRows({ lightList, ...props }: BuilderHudProps & { lightList: ReactNode }) {
  return (
    <>
      {lightList}
      {props.upgradeMessage ? <p className="builderInspector__hint">{props.upgradeMessage}</p> : null}
      <DetectorRows components={props.components} trace={props.trace} beams={props.beams} onSelectComponent={props.onSelectComponent} />
    </>
  );
}

/** The last message. It is always in the page, so a screen reader hears each one as it arrives; the words lose the key a touch screen hasn't got. */
export function StatusToast({ status }: { status: string | null }) {
  return (
    <p className="touchToast" role="status">
      {(status ?? "").replace("⌘Z undoes.", "Undo reverts it.")}
    </p>
  );
}

export function ViewRows(props: BuilderHudProps) {
  const { lighting, onLightingChange } = props;
  // the camera's own turn, not the view last chosen: two fingers may have tilted it since
  const fromAbove = useSyncExternalStore(subscribeCameraOrientation, () => looksStraightDown(cameraOrientation()), () => false);
  return (
    <Rows>
      <SwitchRow label="From above" on={fromAbove} onToggle={() => props.onViewChange(fromAbove ? "iso" : "top")} />
      <SwitchRow label="Labels" on={props.showLabels} onToggle={props.onToggleLabels} />
      <SwitchRow label="Grid holes" on={props.showGrid} onToggle={props.onToggleGrid} />
      <SwitchRow label="Lengths" on={props.showDistances} onToggle={props.onToggleDistances} />
      <SwitchRow label="Posts" on={props.showPosts} onToggle={props.onTogglePosts} />
      <SwitchRow label="Monitors" on={props.showMonitors} onToggle={props.onToggleMonitors} />
      <SwitchRow label="Shadows" on={lighting.shadows} onToggle={() => onLightingChange({ shadows: !lighting.shadows })} />
      <SwitchRow label="Simple drawing" on={props.quality === "light"} onToggle={props.onToggleQuality} />
      {props.showLabels ? (
        <SliderField
          label="Label size"
          display={`${Math.round(props.labelScale * 100)}%`}
          range={LABEL_SCALE_RANGE}
          step={0.05}
          value={props.labelScale}
          onBegin={props.onCheckpoint}
          onChange={props.onLabelScaleChange}
        />
      ) : null}
      <SliderField
        label="Brightness"
        display={`${Math.round(lighting.brightness * 100)}%`}
        range={BRIGHTNESS_RANGE}
        step={0.05}
        value={lighting.brightness}
        onBegin={() => {}}
        onChange={(brightness) => onLightingChange({ brightness })}
      />
      {props.beamsV2 ? (
        <SliderField
          label="Beam size"
          display={`×${props.beamSize}`}
          // on ln(size), so each step is the same ratio
          range={[Math.log(BEAM_SIZE_RANGE[0]), Math.log(BEAM_SIZE_RANGE[1])]}
          step={(Math.log(BEAM_SIZE_RANGE[1]) - Math.log(BEAM_SIZE_RANGE[0])) / 100}
          value={Math.log(props.beamSize)}
          onBegin={props.onCheckpoint}
          onChange={(logSize) => props.onBeamSizeChange(Math.round(Math.exp(logSize) * 10) / 10)}
        />
      ) : null}
    </Rows>
  );
}

/** Everything that isn't needed while building: search, drawing, files, the look and help, under the QUOP mark. */
export function TouchMenu({
  components,
  frames,
  groups,
  onStartBeam,
  onStartFrame,
  onStartConnect,
  onStartGroupMode,
  onExportPng,
  onResetExample,
  onClear,
  onToggleMode,
  onSearch,
  onShowJson,
  onShowBrief,
  onShowGuide,
  onShowLists,
  onShowKeys,
  keyScheme,
  onKeyScheme,
}: BuilderHudProps & MenuActions & { onShowLists: () => void }) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useTheme();
  const router = useRouter();
  const ref = useBubbleDismiss(open, () => setOpen(false));
  const twoParts = components.length >= 2;
  const item = (icon: IconName, label: string, run: () => void, disabled = false) => (
    <button
      type="button"
      className="touchRow"
      disabled={disabled}
      onClick={() => {
        setOpen(false);
        run();
      }}
    >
      <Icon name={icon} size={20} />
      <span>{label}</span>
    </button>
  );
  return (
    <div className="touchTop touchTop--left" ref={ref}>
      <button
        type="button"
        className="touchBrand"
        aria-label="QUOP menu"
        aria-expanded={open}
        aria-controls="touch-menu"
        data-guide="file"
        onClick={() => setOpen((current) => !current)}
      >
        <span className="builderBrand__mark">QUOP</span>
        <Icon name="chevron" size={16} />
      </button>
      {open ? (
        <div id="touch-menu" className="touchMenu" role="group" aria-label="QUOP menu">
          <div className="touchColumns">
          {item("search", "Search", onSearch)}
          <h3>Draw</h3>
          {item("beam", "Beam", onStartBeam, !twoParts)}
          {item("frame", "Frame", onStartFrame)}
          {item("connect", "Cable", onStartConnect, !twoParts)}
          {item("groups", "Group parts", onStartGroupMode, !twoParts)}
          {frames.length || groups.length ? item("viewList", "Frames and groups", onShowLists) : null}
          <h3>Setup</h3>
          {item("braces", "Open or save (.json)", onShowJson)}
          {item("image", "Save picture (.png)", onExportPng)}
          {item("example", "Load the example", onResetExample)}
          {item("trash", "Clear the table", onClear)}
          <h3>Look and help</h3>
          {item("theme", "Day or night", onToggleMode)}
          <label className="touchRow">
            <Icon name="spectrum" size={20} />
            <span>Theme</span>
            <select value={theme} onChange={(event) => setTheme(event.target.value as SiteTheme)}>
              {SITE_THEMES.map((name) => <option key={name} value={name}>{SITE_THEME_NAMES[name]}</option>)}
            </select>
          </label>
          {onShowKeys ? (
            <label className="touchRow">
              <Icon name="more" size={20} />
              <span>Keys</span>
              <select value={keyScheme} onChange={(event) => onKeyScheme(event.target.value as KeyScheme)}>
                {KEY_SCHEME_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          ) : null}
          {item("info", "Guide", onShowGuide)}
          {onShowKeys ? item("more", "Cheat sheet", onShowKeys) : null}
          {item("copy", "AI brief", onShowBrief)}
          {item("back", "Back to the site", () => router.push("/"))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export type MenuActions = {
  onSearch: () => void;
  onShowJson: () => void;
  onShowBrief: () => void;
  onShowGuide: () => void;
  /** null where keys go unnamed, which is until a keyboard is used */
  onShowKeys: (() => void) | null;
};

/** Closes the parts when something is selected, a mode starts or the bare table is tapped. Their open state is the scene's, so an effect has to ask for it. */
export function useClosingTray(
  { trayOpen, emptyClicks, onCloseTray }: Pick<BuilderHudProps, "trayOpen" | "emptyClicks" | "onCloseTray">,
  busy: boolean,
) {
  const seenClicks = useRef(emptyClicks);
  useEffect(() => {
    const tapped = seenClicks.current !== emptyClicks;
    seenClicks.current = emptyClicks;
    if (trayOpen && (busy || tapped)) onCloseTray();
  }, [busy, emptyClicks, trayOpen, onCloseTray]);
}

/** The modes that wait for taps on the table: what to tap, and the one button that ends them. */
export function modeBar(props: BuilderHudProps): { title: string; detail: string; end: string; onEnd: () => void } | null {
  const picked = props.selected.length;
  if (props.aimPickId) {
    const id = props.aimPickId;
    return { title: "Aim", detail: "Tap the part to aim at", end: "Cancel", onEnd: () => props.onPickAim(id) };
  }
  if (props.groupMode)
    return {
      title: "Group",
      detail: picked ? `${picked} picked` : "Tap parts, or hold and drag",
      end: picked >= GROUP_MIN_PARTS ? `Group ${picked} parts` : "Cancel",
      onEnd: props.onFinishGroupMode,
    };
  if (props.addingStops)
    return { title: "Stops", detail: "Tap parts to add them", end: "Done", onEnd: props.onToggleAddStops };
  return null;
}

type Drawing = {
  title: string;
  detail: string;
  onCancel: () => void;
  /** takes back the last tap, null when there is none */
  onBack?: (() => void) | null;
  /** null until there is enough to finish */
  onDone?: (() => void) | null;
  kinds?: { value: ConnectionKind; onChange: (kind: ConnectionKind) => void };
};

/** The beam, frame or cable being drawn: what to tap next, and what its buttons do. */
export function drawingOf(props: BuilderHudProps): Drawing | null {
  const { beamDraft, frameCorners, connectDraft, components } = props;
  if (props.beamMode) {
    const last = componentById(components, beamDraft.at(-1) ?? "");
    return {
      title: "Beam",
      detail: last ? `${beamDraft.length === 1 ? "From" : `${beamDraft.length} stops, to`} ${componentDisplayName(last)}` : "Tap parts in order",
      onCancel: props.onCancelBeam,
      onBack: beamDraft.length ? props.onUndoBeamStep : null,
      onDone: beamDraft.length >= 2 ? props.onFinishBeam : null,
    };
  }
  if (props.drawingFrame)
    return {
      title: "Frame",
      detail: frameCorners === 0 ? "Drag a box, or tap corners" : `${frameCorners} corner${frameCorners === 1 ? "" : "s"}`,
      onCancel: props.onCancelFrame,
      onBack: frameCorners ? props.onUndoFrameCorner : null,
      onDone: frameCorners >= FRAME_MIN_CORNERS ? props.onFinishFrame : null,
    };
  if (connectDraft) {
    const from = componentById(components, connectDraft.from ?? "");
    return {
      title: "Connect",
      detail: from ? `From ${componentDisplayName(from)}, to…` : "Tap two parts",
      onCancel: props.onCancelConnect,
      kinds: { value: connectDraft.kind, onChange: props.onConnectKindChange },
    };
  }
  return null;
}

/** The buttons of a drawing. A cable is finished by its second tap, so it has its kinds in place of Back and Done. */
export function DrawingBar({ title, detail, onCancel, onBack, onDone, kinds }: Drawing) {
  return (
    <>
      <Head title={title} detail={detail} />
      <div className="touchActs">
        <Act icon="close" label="Cancel" onClick={onCancel} />
        {kinds ? (
          CONNECTION_KIND_IDS.map((kind) => (
            <button key={kind} type="button" className="touchAct" aria-pressed={kinds.value === kind} onClick={() => kinds.onChange(kind)}>
              {CONNECTION_KINDS[kind].label}
            </button>
          ))
        ) : (
          <>
            <Act icon="undo" label="Back" disabled={!onBack} onClick={() => onBack?.()} />
            <Act icon="check" label="Done" tone="main" disabled={!onDone} onClick={() => onDone?.()} />
          </>
        )}
      </div>
    </>
  );
}

/** The selection's name and place, whatever kind of thing it is, and how to delete it. */
export function selectionOf(props: BuilderHudProps): { title: string; detail?: string; onDelete?: () => void } | null {
  const { selected, selectedBeam, selectedFrame, selectedConnection } = props;
  if (selected.length > 1) return { title: `${selected.length} parts selected`, onDelete: props.onDeleteSelected };
  if (selected.length === 1) {
    const [x, , z] = selected[0].position;
    return { title: componentDisplayName(selected[0]), detail: `X ${mm(x)} · Z ${mm(z)} mm`, onDelete: props.onDeleteSelected };
  }
  if (props.selectedBranch) {
    const laser = componentById(props.components, props.selectedBranch.laserId);
    return { title: "Branch", detail: laser ? `of ${componentDisplayName(laser)}` : undefined };
  }
  if (selectedBeam) {
    const pinned = traceRoutes(props.trace, props.beams).some((route) => route.beam?.id === selectedBeam.id);
    return {
      title: beamDisplayName(selectedBeam),
      onDelete: () => (pinned ? props.onUnpinRoute(selectedBeam.id) : props.onDeleteBeam(selectedBeam.id)),
    };
  }
  if (selectedFrame) return { title: frameDisplayName(selectedFrame), onDelete: () => props.onDeleteFrame(selectedFrame.id) };
  if (selectedConnection)
    return {
      title: CONNECTION_KINDS[selectedConnection.kind].label,
      onDelete: () => props.onDeleteConnection(selectedConnection.id),
    };
  return null;
}

