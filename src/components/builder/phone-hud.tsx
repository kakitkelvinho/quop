"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { canAim } from "@/components/builder/aim-settling";
import { BEAM_SIZE_RANGE } from "@/components/builder/beam-drawing";
import type { BuilderHudProps } from "@/components/builder/builder-hud-props";
import { Icon, IconButton, type IconName } from "@/components/builder/builder-icons";
import { cameraOrientation, subscribeCameraOrientation } from "@/components/builder/camera-orientation";
import { GROUP_MIN_PARTS } from "@/components/builder/group-mode";
import { FINE_GRID_MM, GRID_SIZE_MM } from "@/components/builder/builder-constants";
import { MonitorReadings } from "@/components/builder/monitor-readings";
import { nudgeButtons } from "@/components/builder/nudge-pad";
import { PhonePartsShelf } from "@/components/builder/phone-parts-shelf";
import { BRIGHTNESS_RANGE } from "@/components/builder/scene-theme";
import { ShareMenu } from "@/components/builder/share-menu";
import { traceRoutes } from "@/components/builder/trace-routes";
import {
  AIMED_DETECTORS, beamDisplayName, componentById, componentDisplayName, CONNECTION_KINDS, frameDisplayName,
  LABEL_SCALE_RANGE,
} from "@/components/builder/types";
import { useBubbleDismiss } from "@/components/builder/use-bubble-dismiss";
import { useTurnHint } from "@/components/builder/use-turn-hint";
import { SliderField } from "@/components/builder/inspector-fields";
import { SITE_THEME_NAMES, SITE_THEMES, useTheme, type SiteTheme } from "@/components/site-theme";

/** What the bar opens into from rest. */
type Sheet = "light" | "view" | "lists";
/** What the bar opens into from a selection. */
type Tool = "edit" | "nudge";

const mm = (value: number) => `${Number(value.toFixed(1))}`.replace("-", "−");

function Act({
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
      className={`phoneAct${tone ? ` is-${tone}` : ""}`}
      aria-label={badge?.count ? `${label}, ${badge.count} ${badge.noun}${badge.count === 1 ? "" : "s"}` : undefined}
      disabled={disabled}
      data-guide={guide}
      onClick={onClick}
    >
      <Icon name={icon} size={24} />
      <span>{label}</span>
      {badge?.count ? <span className="phoneAct__badge" aria-hidden="true">{badge.count}</span> : null}
    </button>
  );
}

function Head({ title, detail, children }: { title: string; detail?: string; children?: ReactNode }) {
  return (
    <div className="phoneHead">
      <h2>{title}</h2>
      {detail ? <span className="phoneHead__detail">{detail}</span> : null}
      <span className="phoneHead__buttons">{children}</span>
    </div>
  );
}

function TextButton({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="phoneText" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

/** A sheet's scrolling rows, in two columns on a phone held sideways. The columns are a box of their own: in one of limited height they would run off to the right. */
function Rows({ children }: { children: ReactNode }) {
  return (
    <div className="phoneList">
      <div className="phoneColumns">{children}</div>
    </div>
  );
}

function SwitchRow({ label, on, onToggle }: { label: string; on: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="phoneRow" onClick={onToggle}>
      <span>{label}</span>
      <span className="phoneSwitch" aria-hidden="true" />
    </button>
  );
}

/** Four arrows that point the way each step goes in the view as it is turned now, and the size of a step. */
function NudgePad({ onNudge }: { onNudge: (dxMm: number, dzMm: number) => void }) {
  const [stepMm, setStepMm] = useState(GRID_SIZE_MM);
  const camera = useSyncExternalStore(subscribeCameraOrientation, cameraOrientation, cameraOrientation);
  return (
    <div className="phonePad">
      {nudgeButtons(camera).map(({ label, dx, dz, arrowDeg }) => (
        <button key={label} type="button" aria-label={`Nudge ${label}`} onClick={() => onNudge(dx * stepMm, dz * stepMm)}>
          <span style={{ transform: `rotate(${arrowDeg}deg)` }}><Icon name="arrow" size={20} /></span>
          {label}
        </button>
      ))}
      <div className="phonePad__steps" role="group" aria-label="Step">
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
          <button key={detector.id} type="button" className="phoneRow" onClick={() => onSelectComponent(detector.id)}>
            <span>{componentDisplayName(detector)}</span>
            <span className="phoneRow__value">
              {arriving.length ? `${Math.round(arriving[0].lengthMm)} mm${arriving.length > 1 ? ` · ${arriving.length} paths` : ""}` : "no light"}
            </span>
          </button>
        );
      })}
    </section>
  );
}

function ViewRows(props: BuilderHudProps) {
  const { lighting, onLightingChange } = props;
  return (
    <Rows>
      <SwitchRow label="From above" on={props.view === "top"} onToggle={() => props.onViewChange(props.view === "top" ? "iso" : "top")} />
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
function PhoneMenu({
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
}: BuilderHudProps & MenuActions & { onShowLists: () => void }) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useTheme();
  const router = useRouter();
  const ref = useBubbleDismiss(open, () => setOpen(false));
  const twoParts = components.length >= 2;
  const item = (icon: IconName, label: string, run: () => void, disabled = false) => (
    <button
      type="button"
      className="phoneRow"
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
    <div className="phoneTop phoneTop--left" ref={ref}>
      <button
        type="button"
        className="phoneBrand"
        aria-label="QUOP menu"
        aria-expanded={open}
        aria-controls="phone-menu"
        data-guide="file"
        onClick={() => setOpen((current) => !current)}
      >
        <span className="builderBrand__mark">QUOP</span>
        <Icon name="chevron" size={16} />
      </button>
      {open ? (
        <div id="phone-menu" className="phoneMenu" role="group" aria-label="QUOP menu">
          <div className="phoneColumns">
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
          <label className="phoneRow">
            <Icon name="spectrum" size={20} />
            <span>Theme</span>
            <select value={theme} onChange={(event) => setTheme(event.target.value as SiteTheme)}>
              {SITE_THEMES.map((name) => <option key={name} value={name}>{SITE_THEME_NAMES[name]}</option>)}
            </select>
          </label>
          {item("info", "Guide", onShowGuide)}
          {item("copy", "AI brief", onShowBrief)}
          {item("back", "Back to the site", () => router.push("/"))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

type MenuActions = {
  onSearch: () => void;
  onShowJson: () => void;
  onShowBrief: () => void;
  onShowGuide: () => void;
};

/** The modes that wait for taps on the table: what to tap, and the one button that ends them. */
function modeBar(props: BuilderHudProps): { title: string; detail: string; end: string; onEnd: () => void } | null {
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
  if (props.drawingFrame)
    return {
      title: "Frame",
      detail: props.frameCorners === 0 ? "Drag a box, or tap corners" : "Tap the first corner to finish",
      end: "Cancel",
      onEnd: props.onCancelFrame,
    };
  if (props.addingStops)
    return { title: "Stops", detail: "Tap parts to add them", end: "Done", onEnd: props.onToggleAddStops };
  return null;
}

/** The selection's name and place, whatever kind of thing it is, and how to delete it. */
function selectionOf(props: BuilderHudProps): { title: string; detail?: string; onDelete?: () => void } | null {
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

/**
 * The Tabletop's controls on a phone, in place of the computer's: one bar at the foot of the
 * screen, whichever way the phone is held, with QUOP and Share in the top corners. The bar is one
 * thing at a time: at rest, Undo, Redo, Add, Light and View; with something selected, its actions;
 * and Add, Light, View, Edit and Nudge open it upwards into a sheet that ends with Done.
 */
export function PhoneHud({
  inspector,
  inspectorKey,
  drafting,
  covered,
  lightList,
  frameList,
  groupList,
  ...props
}: BuilderHudProps &
  MenuActions & {
    /** the fields of what is selected, or of the beam or cable being drawn */
    inspector: ReactNode;
    inspectorKey: string | undefined;
    /** a beam or cable is being drawn: the inspector holds its Finish and Cancel */
    drafting: boolean;
    /** a panel or card lies over the table */
    covered: boolean;
    lightList: ReactNode;
    frameList: ReactNode;
    groupList: ReactNode;
  }) {
  const { selected, pendingPlace, trayOpen, dragging, emptyClicks, onCloseTray, onCover } = props;
  const [sheet, setSheet] = useState<Sheet | null>(null);
  // held with what it was opened for, so another selection starts from its actions again
  const [tool, setTool] = useState<{ name: Tool; key: string | undefined } | null>(null);
  const openTool = (name: Tool) => setTool({ name, key: inspectorKey });
  const closeTool = () => setTool(null);

  const mode = modeBar(props);
  const selection = selectionOf(props);
  const busy = Boolean(mode) || drafting || Boolean(selection);
  if (busy && sheet) setSheet(null);
  // a drag needs the table in view; the nudge pad is low enough to stay
  if (dragging && tool?.name === "edit") setTool(null);
  const [seenClicks, setSeenClicks] = useState(emptyClicks);
  if (seenClicks !== emptyClicks) {
    setSeenClicks(emptyClicks);
    setSheet(null);
  }
  // the shelf's open state is the scene's: a selection, a mode or a tap on the bare table closes it
  const shelfClicks = useRef(emptyClicks);
  useEffect(() => {
    const tapped = shelfClicks.current !== emptyClicks;
    shelfClicks.current = emptyClicks;
    if (trayOpen && (busy || tapped)) onCloseTray();
  }, [busy, emptyClicks, trayOpen, onCloseTray]);

  const [turnHint, dismissTurnHint] = useTurnHint();

  const barRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const report = () => {
      const top = (bar.querySelector(".monitorReadings") ?? bar).getBoundingClientRect().top;
      onCover(Math.round(bar.getBoundingClientRect().bottom - top));
    };
    const observer = new ResizeObserver(report);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [onCover]);

  const one = selected.length === 1 ? selected[0] : null;
  const turns = (
    <>
      {selected.length ? <Act icon="rotateRight" label="Turn" onClick={() => props.onRotateSelected(1)} /> : null}
      {one && canAim(one) ? <Act icon="flip" label="Flip" onClick={() => props.onFlipAim(one.id)} /> : null}
    </>
  );
  const done = (close: () => void) => <TextButton onClick={close}>Done</TextButton>;
  const activeTool = tool && tool.key === inspectorKey ? tool.name : null;

  let kind = "rest";
  let content: ReactNode;
  if (mode) {
    kind = "mode";
    content = <Head title={mode.title} detail={mode.detail}><TextButton onClick={mode.onEnd}>{mode.end}</TextButton></Head>;
  } else if (drafting) {
    kind = "draft";
    content = <div className="phoneFields">{inspector}</div>;
  } else if (selection && pendingPlace) {
    kind = "actions";
    content = (
      <>
        <Head title={selection.title} detail="Drag it, or place it here" />
        <div className="phoneActs">
          <Act icon="close" label="Cancel" onClick={pendingPlace.onCancel} />
          {turns}
          <Act icon="check" label="Place" tone="main" onClick={pendingPlace.onPlace} />
        </div>
      </>
    );
  } else if (selection && activeTool === "nudge") {
    kind = "nudge";
    content = (
      <>
        <Head title={selection.title} detail={selection.detail}>{done(closeTool)}</Head>
        <NudgePad onNudge={props.onNudgeSelected} />
      </>
    );
  } else if (selection && activeTool === "edit") {
    kind = "edit";
    content = (
      <>
        <Head title={selection.title} detail={selection.detail}>{done(closeTool)}</Head>
        <div className="phoneFields">{inspector}</div>
      </>
    );
  } else if (selection) {
    kind = "actions";
    const canNudge = selected.length > 0 || props.selectedFrame !== null;
    content = (
      <>
        <Head title={selection.title} detail={selection.detail}>
          {selected.length ? (
            <IconButton
              icon={props.selectMore ? "check" : "select"}
              label={props.selectMore ? "Done selecting" : "Select more parts"}
              active={props.selectMore}
              onClick={props.onToggleSelectMore}
            />
          ) : null}
          <TextButton onClick={() => openTool("edit")}>Edit</TextButton>
          <IconButton icon="close" label="Deselect" onClick={props.onDeselect} />
        </Head>
        {selection.onDelete ? (
          <div className="phoneActs">
            {turns}
            {canNudge ? <Act icon="nudge" label="Nudge" onClick={() => openTool("nudge")} /> : null}
            {selected.length ? <Act icon="duplicate" label="Copy" onClick={props.onDuplicateSelected} /> : null}
            <Act icon="trash" label="Delete" tone="danger" onClick={selection.onDelete} />
          </div>
        ) : null}
      </>
    );
  } else if (trayOpen) {
    kind = "shelf";
    content = (
      <>
        <Head title="Add a part" detail="Tap, or drag it up">
          <IconButton icon="search" label="Search parts" onClick={props.onSearch} />
          {done(onCloseTray)}
        </Head>
        <PhonePartsShelf
          onPick={({ type, symbol }) => props.onPickType(type, symbol)}
          onPull={({ type, symbol }) => props.onPullPart(type, symbol)}
          onDrop={props.onDropPart}
        />
      </>
    );
  } else if (sheet === "light") {
    kind = "sheet";
    content = (
      <>
        <Head title="Light">{done(() => setSheet(null))}</Head>
        <Rows>
          {lightList}
          {props.upgradeMessage ? <p className="builderInspector__hint">{props.upgradeMessage}</p> : null}
          <DetectorRows components={props.components} trace={props.trace} beams={props.beams} onSelectComponent={props.onSelectComponent} />
        </Rows>
      </>
    );
  } else if (sheet === "view") {
    kind = "sheet";
    content = (
      <>
        <Head title="View">
          <TextButton
            onClick={() => {
              setSheet(null);
              props.onFit();
            }}
          >
            Fit
          </TextButton>
          {done(() => setSheet(null))}
        </Head>
        <ViewRows {...props} />
      </>
    );
  } else if (sheet === "lists" && (frameList || groupList)) {
    kind = "sheet";
    content = (
      <>
        <Head title="Frames and groups">{done(() => setSheet(null))}</Head>
        <Rows>
          {frameList}
          {groupList}
        </Rows>
      </>
    );
  } else {
    content = (
      <div className="phoneActs" role="toolbar" aria-label="Tabletop">
        <Act icon="undo" label="Undo" onClick={props.onUndo} disabled={!props.canUndo} guide="undo" />
        <Act icon="redo" label="Redo" onClick={props.onRedo} disabled={!props.canRedo} />
        <Act icon="add" label="Add" tone="main" onClick={props.onToggleTray} guide="add" />
        <Act icon="beam" label="Light" onClick={() => setSheet("light")} guide="beams" badge={{ count: props.trace.checks.length, noun: "check" }} />
        <Act icon="iso" label="View" onClick={() => setSheet("view")} guide="view" />
      </div>
    );
  }

  const moving = selected.length > 0 && (kind === "actions" || kind === "nudge");
  const inspecting = drafting || (Boolean(selection) && !mode);
  return (
    <>
      <PhoneMenu {...props} onShowLists={() => setSheet("lists")} />
      <div className="phoneTop phoneTop--right">
        <ShareMenu getShareUrl={props.getShareUrl} onCopyLink={props.onCopyLink} onDownload={props.onSave} />
      </div>
      {/* always there, so a screen reader hears each message as it arrives; the words lose the key a phone hasn't got */}
      <p className="phoneToast" role="status">
        {(props.status ?? "").replace("⌘Z undoes.", "Undo reverts it.")}
      </p>
      {turnHint && kind === "rest" && !covered ? (
        <div className="phoneTurn">
          <Icon name="turnPhone" size={24} />
          <span>Turn your phone for a wider table</span>
          <IconButton icon="close" label="Dismiss the turn hint" onClick={dismissTurnHint} />
        </div>
      ) : null}
      <aside
        ref={barRef}
        className={`phoneBar phoneBar--${kind}`}
        aria-label={inspecting ? "Inspector" : trayOpen ? "Parts" : "Controls"}
        data-guide={inspecting ? "inspector" : undefined}
      >
        {moving && props.showMonitors ? <MonitorReadings components={props.components} trace={props.trace} /> : null}
        {content}
      </aside>
    </>
  );
}
