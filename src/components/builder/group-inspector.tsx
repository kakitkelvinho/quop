"use client";

// The inspector for a group, and the menu that adds a selection to groups.

import { type ReactNode, useState, useRef, useId, useEffect, type KeyboardEvent } from "react";
import { IconButton, Icon } from "@/components/builder/builder-icons";
import { membership, joinsOnToggle } from "@/components/builder/groups";
import {
  type BuilderComponent, type Group, heightRange, MOUNTED_TYPES, DEFAULT_MOUNT_COLOR, STAGE_MOUNTABLE_TYPES,
} from "@/components/builder/types";
import { ColorField, HeadTurn, InspectorSection, NumberField } from "@/components/builder/inspector-fields";

/**
 * Several parts at once. They turn, copy and delete together, and share the
 * fields that mean the same for each: height while they all stand at one
 * (and none sits in a host, which sets its particle's), and the mount colour
 * of those held in a mount.
 */
export function GroupInspector({
  selected,
  allComponents,
  onRotate,
  onDuplicate,
  onDelete,
  selectMore,
  onToggleSelectMore,
  onSetHeight,
  onSetMountColor,
  onSetStageMount,
  group,
  canGroup,
  onGroup,
  onUngroup,
  onSetGroupColor,
  onCheckpoint,
  groupsMenu,
}: {
  selected: BuilderComponent[];
  allComponents: BuilderComponent[];
  onRotate: (direction: 1 | -1) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  selectMore: boolean;
  onToggleSelectMore: () => void;
  onSetHeight: (height: number) => void;
  onSetMountColor: (color: string) => void;
  onSetStageMount: (opticId: string, stageId: string | undefined) => void;
  /** the group these parts are, exactly, if any: Ungroup in place of Group */
  group: Group | null;
  /** false while a tool (a beam, a frame, a part to place) holds the table, as for ⌘G */
  canGroup: boolean;
  /** ⌘G's own action */
  onGroup: () => void;
  onUngroup: (id: string) => void;
  /** unrecorded: a pick is made one undo step by onCheckpoint at its start */
  onSetGroupColor: (id: string, color: string) => void;
  onCheckpoint: () => void;
  /** the Add to group menu */
  groupsMenu?: ReactNode;
}) {
  const height = selected[0].position[1];
  const sharedHeight = selected.every((component) => component.position[1] === height && !component.host);
  const ranges = selected.map((component) => heightRange(component.type));
  const min = Math.min(...ranges.map(([low]) => low));
  const max = Math.max(...ranges.map(([, high]) => high));
  const mounted = selected.filter((component) => MOUNTED_TYPES.has(component.type));
  const mountColors = new Set(mounted.map((component) => component.color ?? DEFAULT_MOUNT_COLOR));
  const selectedStage = selected.length === 2 ? selected.find((component) => component.type === "translation-stage") : undefined;
  const selectedOptic = selected.length === 2 ? selected.find((component) => STAGE_MOUNTABLE_TYPES.has(component.type)) : undefined;
  const pairAttached = selectedOptic?.mountStage === selectedStage?.id;
  const stageTaken = selectedStage && allComponents.some((component) => component.id !== selectedOptic?.id && component.mountStage === selectedStage.id);

  return (
    <div className="builderInspector">
      <div className="builderInspector__head">
        <h2>{selected.length} parts selected</h2>
        <HeadTurn onRotate={onRotate} selectMore={selectMore} onToggleSelectMore={onToggleSelectMore} />
        <IconButton icon="duplicate" label="Duplicate (D)" onClick={onDuplicate} />
        <IconButton icon="trash" label="Delete (Delete)" onClick={onDelete} />
      </div>
      <InspectorSection title="Placement">
        <div className="builderInspector__turn">
          <span>Rotate about their centre</span>
          <span className="builderInspector__rotate">
            <IconButton icon="rotateLeft" label="Rotate −15° (Shift R)" onClick={() => onRotate(-1)} />
            <IconButton icon="rotateRight" label="Rotate +15° (R)" onClick={() => onRotate(1)} />
          </span>
        </div>
        {sharedHeight ? (
          <NumberField
            key={selected.map((component) => component.id).join()}
            label="Height"
            unit="mm"
            step={5}
            min={min}
            max={max}
            title={`Optical centre above the breadboard, ${min}–${max} mm; each part stops at its own limits`}
            value={height}
            onChange={onSetHeight}
          />
        ) : null}
      </InspectorSection>
      {selectedStage && selectedOptic ? (
        <InspectorSection title="Mounting">
          <div className="builderInspector__turn">
            <span>Optic on stage</span>
            <button
              type="button"
              className="builderButton"
              disabled={!canGroup || Boolean(stageTaken)}
              title={
                stageTaken
                  ? "This stage already carries another optic"
                  : pairAttached
                    ? "Detach the optic from this stage"
                    : "Mount the optic on this stage"
              }
              onClick={() => onSetStageMount(selectedOptic.id, pairAttached ? undefined : selectedStage.id)}
            >
              {pairAttached ? "Detach" : "Mount"}
            </button>
          </div>
        </InspectorSection>
      ) : null}
      {mounted.length || group ? (
        <InspectorSection title="Appearance" collapsed>
          {mounted.length ? (
            <ColorField
              label={mounted.length === selected.length ? "Mount colour" : `Mount colour (${mounted.length} of ${selected.length})`}
              value={mounted[0].color ?? DEFAULT_MOUNT_COLOR}
              readout={mountColors.size > 1 ? "mixed" : undefined}
              onChange={onSetMountColor}
            />
          ) : null}
          {group ? (
            <ColorField
              key={group.id}
              label="Group colour"
              title={`${group.name}'s colour, as in the Groups box`}
              value={group.color}
              onBegin={onCheckpoint}
              onChange={(color) => onSetGroupColor(group.id, color)}
            />
          ) : null}
        </InspectorSection>
      ) : null}
      <InspectorSection title="Groups">
        <div className="builderInspector__turn">
          {group ? (
            <>
              <span className="builderInspector__group">
                <span className="builderBeamRow__dot" style={{ background: group.color }} />
                <strong>{group.name}</strong>
              </span>
              <button
                type="button"
                className="builderButton"
                title={`Ungroup ${group.name}; its parts stay on the table`}
                disabled={!canGroup}
                onClick={() => onUngroup(group.id)}
              >
                Ungroup
              </button>
            </>
          ) : (
            <>
              <span>Keep them together</span>
              <button
                type="button"
                className="builderButton"
                title="Group the selection (⌘G)"
                aria-keyshortcuts="Meta+G Control+G"
                disabled={!canGroup}
                onClick={onGroup}
              >
                Group
              </button>
            </>
          )}
        </div>
        {groupsMenu}
      </InspectorSection>
    </div>
  );
}

/**
 * The groups a part, a frame or a selection is in, and an Add to group menu:
 * a row per group in the setup, with its colour and name, ticked when it holds
 * the whole selection (a dash when it holds some). Pressing a row puts the
 * selection in or takes it out, and the menu stays open for the next. Esc, Tab
 * or a press outside closes it; the arrows, Home and End move through it.
 * Nothing when the setup has no groups.
 */
export function GroupsMenu({
  groups,
  memberIds,
  onChange,
}: {
  groups: Group[];
  memberIds: string[];
  onChange: (groupId: string, isMember: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLButtonElement>('[role="menuitemcheckbox"]')?.focus();
    const onDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  if (groups.length === 0) return null;

  const held = groups.filter((group) => membership(group, memberIds) !== "none");
  const summary = held.length === 0 ? "In no group" : held.length === 1 ? held[0].name : `${held.length} groups`;

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = [...(listRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemcheckbox"]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const focus = (index: number) => items[(index + items.length) % items.length]?.focus();
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        focus(at + 1);
        break;
      case "ArrowUp":
        event.preventDefault();
        focus(at - 1);
        break;
      case "Home":
        event.preventDefault();
        focus(0);
        break;
      case "End":
        event.preventDefault();
        focus(items.length - 1);
        break;
      case "Escape":
        // the table's own Esc would deselect
        event.preventDefault();
        event.stopPropagation();
        close();
        break;
      case "Tab":
        setOpen(false);
        break;
      default:
        break;
    }
  };

  return (
    <div className="builderGroupsMenu" ref={rootRef}>
      <div className="builderInspector__turn">
        <span className="builderGroupsMenu__summary" title={held.map((group) => group.name).join(", ") || undefined}>
          {held.length ? (
            <span className="builderGroupsMenu__dots" aria-hidden="true">
              {held.slice(0, 5).map((group) => (
                <span key={group.id} className="builderBeamRow__dot" style={{ background: group.color }} />
              ))}
            </span>
          ) : null}
          <span className="builderGroupsMenu__text">{summary}</span>
        </span>
        <button
          ref={triggerRef}
          type="button"
          className="builderButton builderGroupsMenu__trigger"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          onClick={() => setOpen((current) => !current)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" && !open) {
              event.preventDefault();
              setOpen(true);
            } else if (event.key === "Escape" && open) {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
            }
          }}
        >
          Add to group
          <Icon name="chevron" size={14} />
        </button>
      </div>
      {open ? (
        <div
          ref={listRef}
          id={menuId}
          role="menu"
          aria-label="Groups"
          className="builderGroupsMenu__list"
          onKeyDown={onMenuKeyDown}
        >
          {groups.map((group) => {
            const state = membership(group, memberIds);
            return (
              <button
                key={group.id}
                type="button"
                role="menuitemcheckbox"
                tabIndex={-1}
                aria-checked={state === "all" ? true : state === "some" ? "mixed" : false}
                className="builderGroupsMenu__item"
                onClick={() => onChange(group.id, joinsOnToggle(group, memberIds))}
              >
                <span className="builderBeamRow__dot" style={{ background: group.color }} />
                <span className="builderGroupsMenu__name">{group.name}</span>
                <span className="builderGroupsMenu__mark" aria-hidden="true">
                  {state === "all" ? <Icon name="check" size={16} /> : state === "some" ? <Icon name="dash" size={16} /> : null}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
