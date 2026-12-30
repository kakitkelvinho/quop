"use client";

import { useEffect, useState, type ReactNode } from "react";

import { canAim } from "@/components/builder/aim-settling";
import type { BuilderHudProps } from "@/components/builder/builder-hud-props";
import { Icon, IconButton, type IconName } from "@/components/builder/builder-icons";
import { MonitorReadings } from "@/components/builder/monitor-readings";
import { PART_GROUPS } from "@/components/builder/part-groups";
import { PartTile } from "@/components/builder/part-tile";
import { EVERY_PART, PartThumbnailMaker } from "@/components/builder/part-thumbnails";
import { useScenePalette } from "@/components/builder/scene-theme";
import { pictureNames } from "@/components/builder/slides";
import { ShareMenu } from "@/components/builder/share-menu";
import {
  Act, DrawingBar, drawingOf, Head, LightRows, modeBar, NudgePad, Rows, selectionOf, StatusToast, TextButton, TouchMenu, useClosingTray, ViewRows,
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

/** Every part by category, opened by the + and closed once one is added. A tap adds one mid-view; a tile pulled off to the right is placed where it is let go. */
function PartsTray(props: BuilderHudProps & Pick<MenuActions, "onSearch">) {
  const palette = useScenePalette();
  const pull = usePullPart({
    towards: "right",
    onPick: ({ type, symbol }) => props.onPickType(type, symbol),
    onPull: ({ type, symbol }) => props.onPullPart(type, symbol),
    onDrop: props.onDropPart,
  });
  return (
    <aside className="tabletPanel tabletTray" aria-label="Parts">
      <Head title="Add a part">
        <IconButton icon="search" label="Search parts" onClick={props.onSearch} />
        <TextButton onClick={props.onCloseTray}>Done</TextButton>
      </Head>
      <div className="tabletTray__parts">
        {PART_GROUPS.map(({ name, entries }) => (
          <section key={name} aria-label={name}>
            <h3>{name}</h3>
            <div className="tabletTray__tiles">
              {entries.map((entry) => <PartTile key={entry.symbol ?? entry.type} entry={entry} {...pull} />)}
            </div>
          </section>
        ))}
      </div>
      <PartThumbnailMaker parts={EVERY_PART} palette={palette} />
    </aside>
  );
}

/**
 * The Tabletop's controls on a tablet. At rest only the row along the top is there: QUOP, +, Undo
 * and Redo at the left, and the view's buttons and Share at the right. The + opens the parts at the
 * left edge. At the right a panel holds one thing at a time, which is what is selected, or
 * else Light, View or the lists. Drawing, and the modes that wait for taps on the table, have their
 * buttons at its foot.
 */
export function TabletHud({
  inspector,
  inspectorKey,
  lightList,
  frameList,
  groupList,
  ...props
}: BuilderHudProps &
  MenuActions & {
    /** the fields of what is selected */
    inspector: ReactNode;
    inspectorKey: string | undefined;
    lightList: ReactNode;
    frameList: ReactNode;
    groupList: ReactNode;
  }) {
  const { selected, emptyClicks, onCover, onDeselect } = props;
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const mode = modeBar(props);
  const selection = selectionOf(props);
  const drawing = drawingOf(props);
  const waiting = Boolean(mode) || Boolean(drawing);
  const busy = waiting || Boolean(selection);
  if (busy && sheet) setSheet(null);
  useClosingTray(props, busy);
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
  if (waiting || props.placingType || props.pendingPlace) {
    // the table is what matters now; a part waiting for Place has its buttons beside it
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

  return (
    <>
      <TouchMenu {...props} onShowLists={() => toggleSheet("lists")} />
      <div className="touchTop tabletEdit" role="toolbar" aria-label="Add, undo and redo">
        <Tool
          icon="add"
          label="Add"
          pressed={props.trayOpen}
          disabled={waiting}
          guide="add"
          onClick={() => {
            if (selection) onDeselect();
            props.onToggleTray();
          }}
        />
        <div className="tabletEdit__history" data-guide="undo">
          <Tool icon="undo" label="Undo" disabled={!props.canUndo || Boolean(drawing)} onClick={props.onUndo} />
          <Tool icon="redo" label="Redo" disabled={!props.canRedo || Boolean(drawing)} onClick={props.onRedo} />
        </div>
      </div>
      {props.trayOpen ? <PartsTray {...props} /> : null}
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
        <ShareMenu getShareUrl={props.getShareUrl} onCopyLink={props.onCopyLink} onDownload={props.onSave} hasPictures={pictureNames(props.scene).length > 0} />
      </div>
      <StatusToast status={props.status} />
      {open ? (
        // a new selection starts at the top of its own fields
        <aside
          key={selection ? inspectorKey : sheet}
          className="tabletPanel"
          aria-label={label}
          data-guide={label === "Inspector" ? "inspector" : undefined}
        >
          {content}
        </aside>
      ) : null}
      {selected.length && !waiting && props.showMonitors ? <MonitorReadings components={props.components} trace={props.trace} /> : null}
      {mode || drawing ? (
        <aside className="tabletMode" aria-label="Controls">
          {drawing ? <DrawingBar {...drawing} /> : null}
          {mode ? <Head title={mode.title} detail={mode.detail}><TextButton onClick={mode.onEnd}>{mode.end}</TextButton></Head> : null}
        </aside>
      ) : null}
    </>
  );
}
