"use client";

import { useEffect, useState, type ReactNode } from "react";

import { canAim } from "@/components/builder/aim-settling";
import type { BuilderHudProps } from "@/components/builder/builder-hud-props";
import { Icon, IconButton, type IconName } from "@/components/builder/builder-icons";
import { MonitorReadings } from "@/components/builder/monitor-readings";
import { PART_GROUPS } from "@/components/builder/part-groups";
import { PartTile } from "@/components/builder/part-tile";
import { ShareMenu } from "@/components/builder/share-menu";
import {
  Act, Head, LightRows, modeBar, NudgePad, Rows, selectionOf, StatusToast, TextButton, TouchMenu, ViewRows,
  type MenuActions,
} from "@/components/builder/touch-controls";
import { PANEL_COVER_PX } from "@/components/builder/tablet-sizes";
import { usePullPart } from "@/components/builder/use-pull-part";

type Sheet = "light" | "view" | "lists";

function Tool({
  icon,
  label,
  onClick,
  pressed,
  disabled,
  guide,
  badge,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  pressed?: boolean;
  disabled?: boolean;
  guide?: string;
  /** checks to look at, read out after the label */
  badge?: number;
}) {
  return (
    <button
      type="button"
      className="tabletTool"
      aria-label={badge ? `${label}, ${badge} check${badge === 1 ? "" : "s"}` : label}
      aria-pressed={pressed}
      disabled={disabled}
      data-guide={guide}
      onClick={onClick}
    >
      <Icon name={icon} size={24} />
      {badge ? <span className="touchAct__badge" aria-hidden="true">{badge}</span> : null}
    </button>
  );
}

/** Every part by category, always open. A tap adds one mid-view; a tile pulled off to the right is placed where it is let go. */
function PartsTray(props: BuilderHudProps & Pick<MenuActions, "onSearch">) {
  const pull = usePullPart({
    towards: "right",
    onPick: ({ type, symbol }) => props.onPickType(type, symbol),
    onPull: ({ type, symbol }) => props.onPullPart(type, symbol),
    onDrop: props.onDropPart,
  });
  return (
    <aside className="tabletTray" aria-label="Parts">
      <div className="tabletTray__head">
        <h2>Parts</h2>
        <IconButton icon="search" label="Search parts" onClick={props.onSearch} />
      </div>
      <div className="tabletTray__parts" data-guide="add">
        {PART_GROUPS.map(({ name, entries }) => (
          <section key={name} aria-label={name}>
            <h3>{name}</h3>
            <div className="tabletTray__tiles">
              {entries.map((entry) => <PartTile key={entry.symbol ?? entry.type} entry={entry} {...pull} />)}
            </div>
          </section>
        ))}
      </div>
      <div className="touchActs" role="toolbar" aria-label="Undo, redo" data-guide="undo">
        <Act icon="undo" label="Undo" onClick={props.onUndo} disabled={!props.canUndo} />
        <Act icon="redo" label="Redo" onClick={props.onRedo} disabled={!props.canRedo} />
      </div>
    </aside>
  );
}

/**
 * The Tabletop's controls on a tablet, held in two hands: the parts at the left edge, and at the
 * right a panel for one thing at a time, which is what is selected or being drawn, or else Light,
 * View or the lists. QUOP and the view's buttons stand along the top. The modes that wait for taps
 * on the table say so at its foot.
 */
export function TabletHud({
  inspector,
  inspectorKey,
  drafting,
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
    lightList: ReactNode;
    frameList: ReactNode;
    groupList: ReactNode;
  }) {
  const { selected, emptyClicks, onCover, onDeselect } = props;
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const mode = modeBar(props);
  const selection = selectionOf(props);
  if (sheet && (mode || drafting || selection)) setSheet(null);
  const [seenClicks, setSeenClicks] = useState(emptyClicks);
  if (seenClicks !== emptyClicks) {
    setSeenClicks(emptyClicks);
    setSheet(null);
  }
  const toggleSheet = (name: Sheet) => {
    if (selection) onDeselect();
    setSheet((open) => (open === name ? null : name));
  };
  const closeSheet = () => setSheet(null);
  const done = <TextButton onClick={closeSheet}>Done</TextButton>;

  const one = selected.length === 1 ? selected[0] : null;
  let label = "Inspector";
  let content: ReactNode = null;
  if (mode || props.placingType || props.pendingPlace) {
    // the table is what matters now; a part waiting for Place has its buttons beside it
  } else if (drafting) {
    content = <div className="touchFields">{inspector}</div>;
  } else if (selection) {
    content = (
      <>
        {/* one part's X and Z are fields just below */}
        <Head title={selection.title} detail={one ? undefined : selection.detail}>
          {selected.length ? (
            <IconButton
              icon={props.selectMore ? "check" : "select"}
              label={props.selectMore ? "Done selecting" : "Select more parts"}
              active={props.selectMore}
              onClick={props.onToggleSelectMore}
            />
          ) : null}
          <IconButton icon="close" label="Deselect" onClick={onDeselect} />
        </Head>
        {selection.onDelete ? (
          <div className="touchActs">
            {selected.length ? (
              <>
                <Act icon="rotateLeft" label="Left" onClick={() => props.onRotateSelected(-1)} />
                <Act icon="rotateRight" label="Right" onClick={() => props.onRotateSelected(1)} />
              </>
            ) : null}
            {one && canAim(one) ? <Act icon="flip" label="Flip" onClick={() => props.onFlipAim(one.id)} /> : null}
            {selected.length ? <Act icon="duplicate" label="Copy" onClick={props.onDuplicateSelected} /> : null}
            <Act icon="trash" label="Delete" tone="danger" onClick={selection.onDelete} />
          </div>
        ) : null}
        <div className="touchFields touchFields--headed">
          {selected.length || props.selectedFrame ? <NudgePad onNudge={props.onNudgeSelected} /> : null}
          {inspector}
        </div>
      </>
    );
  } else if (sheet === "light") {
    label = "Light";
    content = (
      <>
        <Head title="Light">{done}</Head>
        <Rows><LightRows {...props} lightList={lightList} /></Rows>
      </>
    );
  } else if (sheet === "view") {
    label = "View";
    content = (
      <>
        <Head title="View">{done}</Head>
        <ViewRows {...props} />
      </>
    );
  } else if (sheet === "lists" && (frameList || groupList)) {
    label = "Frames and groups";
    content = (
      <>
        <Head title="Frames and groups">{done}</Head>
        <Rows>
          {frameList}
          {groupList}
        </Rows>
      </>
    );
  }

  const open = content !== null;
  useEffect(() => onCover({ rightPx: open ? PANEL_COVER_PX : 0, bottomPx: 0 }), [open, onCover]);

  const waiting = Boolean(mode) || drafting;
  return (
    <>
      <PartsTray {...props} />
      <TouchMenu {...props} onShowLists={() => toggleSheet("lists")} />
      <div className="touchTop touchTop--right" role="toolbar" aria-label="Light, view and share">
        <Tool
          icon="beam"
          label="Light"
          pressed={sheet === "light"}
          disabled={waiting}
          guide="beams"
          badge={props.trace.checks.length}
          onClick={() => toggleSheet("light")}
        />
        <Tool icon="iso" label="View" pressed={sheet === "view"} disabled={waiting} guide="view" onClick={() => toggleSheet("view")} />
        <Tool icon="fit" label="Fit" onClick={props.onFit} />
        <ShareMenu getShareUrl={props.getShareUrl} onCopyLink={props.onCopyLink} onDownload={props.onSave} />
      </div>
      <StatusToast status={props.status} />
      {open ? (
        // a new selection starts at the top of its own fields
        <aside
          key={selection || drafting ? inspectorKey : sheet}
          className="tabletPanel"
          aria-label={label}
          data-guide={label === "Inspector" ? "inspector" : undefined}
        >
          {content}
        </aside>
      ) : null}
      {selected.length && !mode && props.showMonitors ? <MonitorReadings components={props.components} trace={props.trace} /> : null}
      {mode ? (
        <aside className="tabletMode" aria-label="Controls">
          <Head title={mode.title} detail={mode.detail}><TextButton onClick={mode.onEnd}>{mode.end}</TextButton></Head>
        </aside>
      ) : null}
    </>
  );
}
