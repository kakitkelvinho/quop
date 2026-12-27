"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { canAim } from "@/components/builder/aim-settling";
import type { BuilderHudProps } from "@/components/builder/builder-hud-props";
import { Icon, IconButton } from "@/components/builder/builder-icons";
import { MonitorReadings } from "@/components/builder/monitor-readings";
import { PhonePartsShelf } from "@/components/builder/phone-parts-shelf";
import { ShareMenu } from "@/components/builder/share-menu";
import {
  Act, Head, LightRows, modeBar, NudgePad, Rows, selectionOf, StatusToast, TextButton, TouchMenu, ViewRows,
  type MenuActions,
} from "@/components/builder/touch-controls";
import { useTurnHint } from "@/components/builder/use-turn-hint";

/** What the bar opens into from rest. */
type Sheet = "light" | "view" | "lists";
/** What the bar opens into from a selection. */
type Tool = "edit" | "nudge";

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
      onCover({ rightPx: 0, bottomPx: Math.round(bar.getBoundingClientRect().bottom - top) });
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
    content = <div className="touchFields">{inspector}</div>;
  } else if (selection && pendingPlace) {
    kind = "actions";
    content = (
      <>
        <Head title={selection.title} detail="Drag it, or place it here" />
        <div className="touchActs">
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
        <div className="touchFields touchFields--headed">{inspector}</div>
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
          <div className="touchActs">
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
          <LightRows {...props} lightList={lightList} />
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
      <div className="touchActs" role="toolbar" aria-label="Tabletop">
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
      <TouchMenu {...props} onShowLists={() => setSheet("lists")} />
      <div className="touchTop touchTop--right">
        <ShareMenu getShareUrl={props.getShareUrl} onCopyLink={props.onCopyLink} onDownload={props.onSave} />
      </div>
      <StatusToast status={props.status} />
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
