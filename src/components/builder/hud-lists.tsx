"use client";

// The rail's lists: light (routes, or under v2 lasers) and monitors, frames, and groups.

import { type CSSProperties, useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { Icon, PolarizationIcon, IconButton } from "@/components/builder/builder-icons";
import { type GroupShow, groupShow, nextGroupShow } from "@/components/builder/groups";
import { useRowDrag } from "@/components/builder/use-row-drag";
import { PanelBar, PanelResize } from "@/components/builder/panel-frame";
import { usePanel } from "@/components/builder/use-panel-drag";
import { useBubbleDismiss } from "@/components/builder/use-bubble-dismiss";
import type { TraceResult } from "@/components/builder/trace-scene";
import { type LightRoute, traceRoutes, looseTraceChecks } from "@/components/builder/trace-routes";
import { polarizationLabel, polarizationState } from "@/components/builder/polarization";
import { type MonitorReading, readMonitor } from "@/components/builder/monitor";
import { lengthLabel, powerLabel, timeLabel } from "@/components/builder/monitor-view";
import { rotate } from "@/components/builder/quaternion";
import { laserBeam } from "@/components/builder/component-geometry";
import { formatSignificant } from "@/components/calculators/format-quantity";
import {
  type BuilderComponent, type Beam, componentDisplayName, laserLightColor, beamDisplayName,
  lengthToPicoseconds, type Frame, frameDisplayName, LABEL_MAX_LENGTH, type Group,
} from "@/components/builder/types";

/**
 * A list's panel: as wide as its rows, minimised and brought back by its slot
 * on the panel rail, never maximised.
 */
const LIST_PANEL = { fitWidth: true, minimises: true, maximises: false };

/** a loss's share of the light: the Power sign's battery, read-only */
function PowerMeter({ power }: { power: number }) {
  const percent = Math.round(Math.min(1, Math.max(0, power)) * 100);
  return <span className="builderLightList__power" role="meter" aria-label="Power" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${percent}%`}>
    <span className="builderLightList__battery" aria-hidden="true" style={{ "--power": `${percent}%` } as CSSProperties}><span /></span>
    <span aria-hidden="true">{percent}%</span>
  </span>;
}

/**
 * A Monitor's row in the Light panel: power and radius with one spot; total
 * power, how many spots, and the spread in arrival time with several.
 */
function monitorHeadline({ spots, pairs, totalPower }: MonitorReading, laserPowerMw: (laserId: string) => number | undefined = () => undefined): string {
  if (spots.length === 0) return "no light here";
  // in mW only when every spot's laser has a Power: a share of one laser can't be added to another's
  const known = spots.every((spot) => laserPowerMw(spot.laserId) !== undefined);
  const power = known
    ? powerLabel(spots.reduce((sum, spot) => sum + laserPowerMw(spot.laserId)! * spot.power, 0))
    : `${formatSignificant(totalPower * 100, 3)}%`;
  if (spots.length === 1) return spots[0].gaussian ? `${power} · r ${lengthLabel(spots[0].gaussian.radiusMm)}` : power;
  const widest = pairs.reduce((most, pair) => Math.max(most, pair.deltaTimePs), 0);
  return `${power} · ${spots.length} spots${pairs.length ? ` · Δt ${timeLabel(widest)}` : ""}`;
}

/** Every Monitor's name and headline, in the order they were added. */
export function monitorHeadlines(components: BuilderComponent[], trace: TraceResult): { id: string; name: string; headline: string }[] {
  const partOf = (id: string) => components.find((part) => part.id === id);
  const nameOf = (id: string) => {
    const part = partOf(id);
    return part ? componentDisplayName(part) : id;
  };
  return components.filter((part) => part.type === "monitor").map((monitor) => ({
    id: monitor.id,
    name: componentDisplayName(monitor),
    headline: monitorHeadline(
      readMonitor(trace, monitor.position, rotate(monitor.orientation, [1, 0, 0]), nameOf),
      (id) => partOf(id)?.powerMw,
    ),
  }));
}

export function LightList({
  components, beams, trace, selectedId, besideParts, onSelect, onPin, onUnpin, onHover,
  onSetHidden, onSelectComponent,
}: {
  components: BuilderComponent[];
  beams: Beam[];
  trace: TraceResult;
  selectedId: string | null;
  besideParts: boolean;
  onSelect: (id: string) => void;
  onPin: (route: LightRoute) => void;
  onUnpin: (id: string) => void;
  onHover: (id: string | null) => void;
  onSetHidden: (id: string, hidden: boolean) => void;
  onSelectComponent: (id: string) => void;
}) {
  const panel = usePanel("beams", LIST_PANEL);
  const [openReadout, setOpenReadout] = useState<string | null>(null);
  const routes = traceRoutes(trace, beams);
  const routed = new Set(routes.flatMap((route) => route.beam ? [route.beam.id] : []));
  const handDrawn = beams.filter((beam) => !routed.has(beam.id) && !trace.darkBeamIds?.includes(beam.id));
  const unpinned = routes.filter((route) => !route.beam);
  const looseChecks = looseTraceChecks(trace, routes);
  const nameOf = (id: string) => {
    const component = components.find((part) => part.id === id);
    return component ? componentDisplayName(component) : id;
  };
  const toggleReadout = (id: string) => setOpenReadout((current) => current === id ? null : id);
  const monitors = components.filter((part) => part.type === "monitor");
  const list = (
    <div className={`builderHud__beams builderLightList${besideParts ? " is-besideParts" : ""}`} aria-label="Light" data-guide="beams">
      {unpinned.length ? <button type="button" className="builderLightList__heading" onMouseEnter={() => onHover("*")} onMouseLeave={() => onHover(null)} onFocus={() => onHover("*")} onBlur={() => onHover(null)}>unpinned · {unpinned.length}</button> : null}
      {trace.trees.map((tree) => {
        const laser = components.find((part) => part.id === tree.laserId);
        const own = routes.filter((route) => route.laserId === tree.laserId);
        return <section key={tree.laserId} className="builderLightList__laser">
          <h3><span className="builderBeamRow__dot" style={{ background: laser ? laserLightColor(laser) : undefined }} />{nameOf(tree.laserId)}</h3>
          {own.map((route) => <div key={route.id} className="builderLightList__route" onMouseEnter={() => onHover(route.id)} onMouseLeave={(event) => { if (!event.currentTarget.contains(document.activeElement)) onHover(null); }} onFocus={() => onHover(route.id)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) onHover(null); }}>
            <div className="builderLightList__row">
              {route.beam ? (
                <button type="button" className="builderLightList__beam" aria-pressed={selectedId === route.beam.id} onClick={() => onSelect(route.beam!.id)}>
                  <span className="builderBeamRow__dot" style={{ background: route.beam.color }} />{beamDisplayName(route.beam)}
                </button>
              ) : (
                <button type="button" className="builderLightList__endpoint" aria-label={`Highlight route to ${route.endId ? nameOf(route.endId) : "open light"}`} onClick={() => onHover(route.id)}><span className="builderBeamRow__dot" style={{ background: laser ? laserLightColor(laser) : undefined }} /><span className="builderLightList__endpointName">{nameOf(tree.laserId)} → {route.endId ? nameOf(route.endId) : "open light"}</span></button>
              )}
              <span className="builderLightList__readouts">
                {([
                  { kind: "wavelength", label: "Wavelength", value: "—", icon: "ruler" as const },
                  { kind: "length", label: "Path length", value: `${Math.round(route.lengthMm)} mm`, icon: "clock" as const },
                  { kind: "power", label: "Power", value: `${Math.round(route.power * 100)}%`, icon: null },
                ]).map((readout) => {
                  const id = `${route.id}:${readout.kind}`;
                  return <button
                    key={readout.kind}
                    type="button"
                    className="builderLightList__readout"
                    aria-label={`${readout.label}: ${readout.value === "—" ? "unavailable" : readout.value}`}
                    aria-pressed={openReadout === id}
                    title={readout.kind === "length" ? `Path length · ${lengthToPicoseconds(route.lengthMm).toFixed(1)} ps travel time` : readout.label}
                    onClick={() => toggleReadout(id)}
                  >
                    {readout.icon ? <Icon name={readout.icon} size={16} /> : <span className="builderLightList__battery" style={{ "--power": `${Math.max(0, Math.min(100, route.power * 100))}%` } as CSSProperties}><span /></span>}
                    <span className="builderLightList__readoutValue">{readout.value}</span>
                  </button>;
                })}
                {(() => {
                  const end = route.segments.at(-1);
                  if (!end?.field || !end.direction) return null;
                  const id = `${route.id}:polarization`;
                  const value = polarizationLabel(end.field, end.direction);
                  return <button
                    type="button"
                    className="builderLightList__readout"
                    aria-label={`Polarization: ${value}`}
                    aria-pressed={openReadout === id}
                    title={`Polarization · ${value}`}
                    onClick={() => toggleReadout(id)}
                  >
                    <PolarizationIcon state={polarizationState(end.field, end.direction)} size={16} />
                    <span className="builderLightList__readoutValue">{value}</span>
                  </button>;
                })()}
              </span>
              {route.beam ? <IconButton icon={route.beam.hidden ? "eyeOff" : "eye"} label={`${route.beam.hidden ? "Show" : "Hide"} ${beamDisplayName(route.beam)}`} active={Boolean(route.beam.hidden)} onClick={() => onSetHidden(route.beam!.id, !route.beam!.hidden)} /> : null}
              <IconButton
                icon="pin"
                off={!route.beam}
                label={route.beam ? `Unpin ${beamDisplayName(route.beam)}` : `Pin route to ${route.endId ? nameOf(route.endId) : "open light"}`}
                active={Boolean(route.beam)}
                disabled={!route.beam && route.path.length < 2}
                onClick={() => route.beam ? onUnpin(route.beam.id) : onPin(route)}
              />
            </div>
            {route.checks.map((check) => <button type="button" className="builderLightList__check" key={`${check.kind}-${check.componentId}`} onClick={() => onSelectComponent(check.componentId)}>{check.message}</button>)}
          </div>)}
          {trace.losses?.filter((loss) => loss.laserId === tree.laserId).map((loss, index) => (
            <div key={`${loss.routeId}-${loss.componentId}-${index}`} className="builderLightList__route">
              <div className="builderLightList__readouts">
                <span>Absorbed by {nameOf(loss.componentId)}</span>
                <span>{Math.round(loss.power * 100)}%</span>
              </div>
            </div>
          ))}
        </section>;
      })}
      {monitors.length ? <section className="builderLightList__monitors" aria-label="Monitors"><h3>Monitors</h3>{monitors.map((monitor) => (
        <button key={monitor.id} type="button" className="builderLightList__monitor" onClick={() => onSelectComponent(monitor.id)}>
          <span className="builderLightList__monitorName">{componentDisplayName(monitor)}</span>
          <span className="builderLightList__monitorValue">{monitorHeadline(readMonitor(trace, monitor.position, rotate(monitor.orientation, [1, 0, 0]), nameOf))}</span>
        </button>
      ))}</section> : null}
      {looseChecks.length ? <section className="builderLightList__loose"><h3>Other checks</h3>{looseChecks.map((check) => <button type="button" className="builderLightList__check" key={`${check.kind}-${check.componentId}`} onClick={() => onSelectComponent(check.componentId)}>{check.message}</button>)}</section> : null}
      {handDrawn.length ? <section className="builderLightList__legacy" aria-label="Legacy"><h3>Legacy</h3><div className="builderLightList__drawn" role="list">{handDrawn.map((beam) => {
        const reason = trace.matchedDrawnBeamIds.includes(beam.id)
          ? "No separate traced route for this Beam"
          : trace.checks.find((check) => check.message.startsWith(`${beam.label || beam.id}: `))?.message ?? "Drawn path differs from traced light";
        return <div key={beam.id} className="builderLightList__drawnRow" role="listitem">
          <button type="button" onClick={() => onSelect(beam.id)}><span className="builderBeamRow__dot" style={{ background: beam.color }} />{beamDisplayName(beam)}</button>
          <IconButton icon={beam.hidden ? "eyeOff" : "eye"} label={`${beam.hidden ? "Show" : "Hide"} ${beamDisplayName(beam)}`} active={Boolean(beam.hidden)} onClick={() => onSetHidden(beam.id, !beam.hidden)} />
          <small>{reason}</small>
        </div>;
      })}</div></section> : null}
    </div>
  );
  if (!panel.moves) return <div className="builderIsland builderLightList__panel">{list}</div>;
  return <section {...panel.frame} className={`builderIsland builderHud__frames builderHud__beamsPanel builderLightList__panel${panel.className}`} aria-labelledby="builderLightTitle" data-guide="beams">
    <PanelBar title="Light" titleId="builderLightTitle" grip={false} {...panel.bar} />
    {list}
    {panel.resize ? <PanelResize {...panel.resize} /> : null}
  </section>;
}

/** "780 nm · 5 mW": what sets how a laser's light is drawn */
function laserSummary(laser: BuilderComponent): string {
  // a set value reads as typed: 780 nm, not 780.0 nm
  const plain = (value: number) => String(Number(value.toPrecision(4)));
  const wavelength = `${plain(laserBeam(laser).wavelengthNm)} nm`;
  if (laser.powerMw === undefined) return wavelength;
  const power = laser.powerMw >= 1000 ? `${plain(laser.powerMw / 1000)} W` : `${plain(laser.powerMw)} mW`;
  return `${wavelength} · ${power}`;
}

/**
 * The Light panel under Beam drawing v2 (#463): lasers, each with its switch;
 * Monitors with their headline readouts; hand-drawn Beams; and the checks.
 * There is no list of routes: a lit laser draws all of its light, and a
 * branch is picked on the table. Hovering a laser's row sketches its paths.
 */
export function LaserLightList({
  components, beams, trace, selectedBeamId, besideParts, onToggleLaser, onSelectComponent, onSelectBeam, onHoverLaser,
  onSetHidden, onDeleteBeam,
}: {
  components: BuilderComponent[];
  beams: Beam[];
  trace: TraceResult;
  selectedBeamId: string | null;
  besideParts: boolean;
  onToggleLaser: (id: string) => void;
  onSelectComponent: (id: string) => void;
  onSelectBeam: (id: string) => void;
  onHoverLaser: (id: string | null) => void;
  onSetHidden: (id: string, hidden: boolean) => void;
  onDeleteBeam: (id: string) => void;
}) {
  const panel = usePanel("beams", LIST_PANEL);
  const routes = traceRoutes(trace, beams);
  const routed = new Set(routes.flatMap((route) => route.beam ? [route.beam.id] : []));
  const handDrawn = beams.filter((beam) => !routed.has(beam.id) && !trace.darkBeamIds?.includes(beam.id));
  const lasers = components.filter((part) => part.type === "laser-source");
  const monitors = monitorHeadlines(components, trace);
  const checks = [...new Map([...routes.flatMap((route) => route.checks), ...looseTraceChecks(trace, routes)]
    .map((check) => [`${check.kind}-${check.componentId}`, check])).values()];
  const hover = (id: string | null) => ({
    onMouseEnter: () => onHoverLaser(id),
    onMouseLeave: () => onHoverLaser(null),
    onFocus: () => onHoverLaser(id),
    onBlur: () => onHoverLaser(null),
  });
  const list = (
    <div className={`builderHud__beams builderLightList is-v2${besideParts ? " is-besideParts" : ""}`} aria-label="Light" data-guide="beams">
      {lasers.length ? <section className="builderLightList__lasers" aria-label="Lasers"><h3>Lasers</h3>{lasers.map((laser) => {
        const on = laser.on !== false;
        const name = componentDisplayName(laser);
        const hidden = routes.filter((route) => route.laserId === laser.id && route.beam?.hidden);
        return <div key={laser.id} className={`builderLightList__laserRow${on ? "" : " is-off"}`} {...hover(laser.id)}>
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label={`${name} on`}
            title={on ? `Switch ${name} off` : `Switch ${name} on`}
            className="builderLightList__switch"
            onClick={() => onToggleLaser(laser.id)}
          ><span /></button>
          <button type="button" className="builderLightList__laserName" onClick={() => onSelectComponent(laser.id)}>
            <span className="builderBeamRow__dot" style={{ background: laserLightColor(laser) }} />
            <span>{name}</span>
          </button>
          <span className="builderLightList__laserValue">{laserSummary(laser)}</span>
          {hidden.length ? <button
            type="button"
            className="builderLightList__hidden"
            title="Select a hidden branch, to show it again"
            aria-pressed={hidden.some((route) => route.beam!.id === selectedBeamId)}
            onClick={() => {
              const at = hidden.findIndex((route) => route.beam!.id === selectedBeamId);
              onSelectBeam(hidden[(at + 1) % hidden.length].beam!.id);
            }}
          >{hidden.length} hidden</button> : null}
        </div>;
      })}</section> : null}
      {monitors.length ? <section className="builderLightList__monitors" aria-label="Monitors"><h3>Monitors</h3>{monitors.map((monitor) => (
        <button key={monitor.id} type="button" className="builderLightList__monitor" onClick={() => onSelectComponent(monitor.id)}>
          <span className="builderLightList__monitorName">{monitor.name}</span>
          <span className="builderLightList__monitorValue">{monitor.headline}</span>
        </button>
      ))}</section> : null}
      {handDrawn.length ? <section className="builderLightList__legacy" aria-label="Drawn"><h3>Drawn</h3><div className="builderLightList__drawn" role="list">{handDrawn.map((beam) => (
        <div key={beam.id} className={`builderLightList__drawnRow${beam.hidden ? " is-hidden" : ""}`} role="listitem">
          <button type="button" aria-pressed={selectedBeamId === beam.id} onClick={() => onSelectBeam(beam.id)}><span className="builderBeamRow__dot" style={{ background: beam.color }} />{beamDisplayName(beam)}</button>
          <IconButton icon={beam.hidden ? "eyeOff" : "eye"} label={`Hide ${beamDisplayName(beam)}`} active={Boolean(beam.hidden)} onClick={() => onSetHidden(beam.id, !beam.hidden)} />
          <IconButton icon="trash" label={`Delete ${beamDisplayName(beam)}`} onClick={() => onDeleteBeam(beam.id)} />
        </div>
      ))}</div></section> : null}
      {checks.length ? <section className="builderLightList__loose" aria-label="Checks"><h3>Checks</h3>{checks.map((check) => <button type="button" className="builderLightList__check" key={`${check.kind}-${check.componentId}`} onClick={() => onSelectComponent(check.componentId)}>{check.message}</button>)}</section> : null}
      {lasers.length === 0 && monitors.length === 0 && handDrawn.length === 0 ? <p className="builderInspector__hint">No lasers yet: add one from the parts panel.</p> : null}
    </div>
  );
  if (!panel.moves) return <div className="builderIsland builderLightList__panel">{list}</div>;
  return <section {...panel.frame} className={`builderIsland builderHud__frames builderHud__beamsPanel builderLightList__panel${panel.className}`} aria-labelledby="builderLightTitle" data-guide="beams">
    <PanelBar title="Light" titleId="builderLightTitle" grip={false} {...panel.bar} />
    {list}
    {panel.resize ? <PanelResize {...panel.resize} /> : null}
  </section>;
}

/**
 * The frames section, under the beams box: one row per frame, to select it,
 * drag it to a new place in the list (Alt+↑ / Alt+↓ moves a focused row), hide
 * or show it, or delete it. Focus follows the edit as in the beams box.
 */
export function FrameList({
  frames,
  selectedId,
  onSelect,
  onMove,
  onSetHidden,
  onDelete,
}: {
  frames: Frame[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onMove: (id: string, to: number, how: "drag" | "keyboard") => boolean;
  onSetHidden: (id: string, hidden: boolean) => void;
  onDelete: (id: string) => void;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  // a moved frame's row keeps focus, and a deleted frame's row hands it to the one that took its place
  const focusRow = useRef<number | null>(null);
  useEffect(() => {
    const row = focusRow.current;
    focusRow.current = null;
    const rows = listRef.current?.children;
    if (row === null || !rows?.length) return;
    rows[Math.min(row, rows.length - 1)].querySelector("button")?.focus();
  }, [frames]);

  const { listClass, rowProps } = useRowDrag({
    listRef,
    count: frames.length,
    onMove: (from, to, how) => {
      if (how === "keyboard") focusRow.current = to;
      return onMove(frames[from].id, to, how);
    },
  });
  const panel = usePanel("frames", LIST_PANEL);

  return (
    <section
      {...panel.frame}
      className={`builderIsland builderHud__frames${panel.className}`}
      aria-labelledby="builderFramesTitle"
      data-guide="frames"
    >
      {panel.moves ? (
        <PanelBar title="Frames" titleId="builderFramesTitle" grip={false} {...panel.bar} />
      ) : (
        <h2 id="builderFramesTitle" className="builderHud__listTitle">
          Frames
        </h2>
      )}
      <ul ref={listRef} role="list" className={`builderHud__frameRows ${listClass}`}>
        {frames.map((frame, index) => {
          const name = frameDisplayName(frame);
          const selected = selectedId === frame.id;
          const drag = rowProps(index);
          return (
            <li
              key={frame.id}
              {...drag}
              className={`builderBeamRow${selected ? " is-selected" : ""}${frame.hidden ? " is-hidden" : ""} ${drag.className}`}
            >
              <button type="button" className="builderBeamRow__select" aria-pressed={selected} onClick={() => onSelect(frame.id)}>
                <span className="builderBeamRow__dot builderBeamRow__dot--square" style={{ background: frame.color }} />
                <span className="builderBeamRow__name">{name}</span>
              </button>
              <span className="builderBeamRow__actions" data-no-drag>
                <IconButton
                  icon={frame.hidden ? "eyeOff" : "eye"}
                  // a toggle: the label stays put and aria-pressed carries the state
                  label={`Hide ${name}`}
                  active={Boolean(frame.hidden)}
                  onClick={() => onSetHidden(frame.id, !frame.hidden)}
                />
                <IconButton
                  icon="trash"
                  label={`Delete ${name}`}
                  onClick={() => {
                    focusRow.current = index;
                    onDelete(frame.id);
                  }}
                />
              </span>
            </li>
          );
        })}
      </ul>
      {panel.resize ? <PanelResize {...panel.resize} /> : null}
    </section>
  );
}

/**
 * A group row's ⋯ menu: rename, save it as its own file, ungroup. Closes on a
 * pick, a click outside or Esc.
 */
function GroupRowMenu({
  name,
  onRename,
  onExport,
  onDelete,
}: {
  name: string;
  onRename: () => void;
  onExport: () => void;
  onDelete: () => void;
}) {
  // the list is fixed to the viewport, opening up from the button: the box it
  // sits in scrolls, and would clip it
  const [place, setPlace] = useState<{ left: number; bottom: number } | null>(null);
  const open = place !== null;
  const listRef = useRef<HTMLSpanElement>(null);
  const ref = useBubbleDismiss<HTMLSpanElement>(open, useCallback(() => setPlace(null), []), listRef);
  const run = (action: () => void) => () => {
    setPlace(null);
    action();
  };
  return (
    <span className="builderMenu builderGroupMenu" ref={ref}>
      <button
        type="button"
        className={`builderIconBtn${open ? " is-active" : ""}`}
        aria-label={`More for ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title="More"
        onClick={(event) => {
          if (open) return setPlace(null);
          const box = event.currentTarget.getBoundingClientRect();
          setPlace({ left: box.left, bottom: window.innerHeight - box.top + 4 });
        }}
      >
        <Icon name="more" />
      </button>
      {place
        ? createPortal(
            <span ref={listRef} className="builderMenu__list builderGroupMenu__list" role="menu" style={place}>
              <button type="button" role="menuitem" onClick={run(onRename)}>
                Rename
              </button>
              <button type="button" role="menuitem" onClick={run(onExport)}>
                Export group…
              </button>
              <button type="button" role="menuitem" onClick={run(onDelete)}>
                Delete group
              </button>
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}

/** A group's name, edited in place: Enter or leaving the field keeps it, Esc puts the old one back. */
function GroupNameInput({
  name,
  onDone,
}: {
  name: string;
  onDone: (name: string | null) => void;
}) {
  const [draft, setDraft] = useState(name);
  const done = useRef(false);
  const finish = (value: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(value);
  };
  return (
    <input
      className="builderGroupRow__nameInput"
      aria-label="Group name"
      value={draft}
      maxLength={LABEL_MAX_LENGTH}
      autoFocus
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") finish(draft);
        else if (event.key === "Escape") {
          event.stopPropagation();
          finish(null);
        }
      }}
      onBlur={() => finish(draft)}
    />
  );
}

/**
 * The Groups box, under the frames: one row per group, with its colour (click
 * to change), its name (double-click or ⋯ → Rename to edit it in place), how
 * many members it has, an eye to hide or show it, and a ⋯ menu. Press a row to
 * select its parts; hover it to outline its members on the table.
 */
export function GroupList({
  groups,
  renamingId,
  onSelect,
  onHover,
  onRename,
  onRenameStart,
  onSetColor,
  onCheckpoint,
  onSetHidden,
  onExport,
  onDelete,
}: {
  groups: Group[];
  /** the group whose name is being edited, if any */
  renamingId: string | null;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
  /** null leaves the name as it was */
  onRename: (id: string, name: string | null) => void;
  onRenameStart: (id: string) => void;
  /** unrecorded: a picker's drag is one undo step by onCheckpoint at its start */
  onSetColor: (id: string, color: string) => void;
  onCheckpoint: () => void;
  onSetHidden: (id: string, show: GroupShow) => void;
  /** download the group as its own setup file */
  onExport: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const picking = useRef<string | null>(null);
  const panel = usePanel("groups", LIST_PANEL);
  return (
    <section
      {...panel.frame}
      className={`builderIsland builderHud__frames${panel.className}`}
      aria-labelledby="builderGroupsTitle"
      data-guide="groups"
    >
      {panel.moves ? (
        <PanelBar title="Groups" titleId="builderGroupsTitle" grip={false} {...panel.bar} />
      ) : (
        <h2 id="builderGroupsTitle" className="builderHud__listTitle">
          Groups
        </h2>
      )}
      <ul role="list" className="builderHud__frameRows" onPointerLeave={() => onHover(null)}>
        {groups.map((group) => {
          const show = groupShow(group);
          const next = nextGroupShow(show);
          return (
          <li
            key={group.id}
            className={`builderBeamRow builderGroupRow${show === "hidden" ? " is-hidden" : show === "faded" ? " is-faded" : ""}`}
            onPointerEnter={() => onHover(group.id)}
            onFocus={() => onHover(group.id)}
            onBlur={() => onHover(null)}
          >
            <label className="builderGroupRow__swatch" title="Colour" style={{ background: group.color }}>
              <input
                type="color"
                aria-label={`${group.name} colour`}
                value={group.color}
                onChange={(event) => {
                  if (picking.current !== group.id) {
                    picking.current = group.id;
                    onCheckpoint();
                  }
                  onSetColor(group.id, event.target.value);
                }}
                onBlur={() => {
                  picking.current = null;
                }}
              />
            </label>
            {renamingId === group.id ? (
              <GroupNameInput name={group.name} onDone={(name) => onRename(group.id, name)} />
            ) : (
              <button
                type="button"
                className="builderBeamRow__select"
                title="Select its parts · double-click to rename"
                onClick={() => onSelect(group.id)}
                onDoubleClick={() => onRenameStart(group.id)}
              >
                <span className="builderBeamRow__name">{group.name}</span>
                <span className="builderReadout">{group.members.length}</span>
              </button>
            )}
            <span className="builderBeamRow__actions">
              {/* one eye, three steps; the label says what the next click does */}
              <IconButton
                icon={show === "hidden" ? "eyeOff" : show === "faded" ? "eyeFaded" : "eye"}
                label={`${next === "faded" ? "Fade" : next === "hidden" ? "Hide" : "Show"} ${group.name}`}
                active={show !== "shown"}
                onClick={() => onSetHidden(group.id, next)}
              />
              <GroupRowMenu
                name={group.name}
                onRename={() => onRenameStart(group.id)}
                onExport={() => onExport(group.id)}
                onDelete={() => onDelete(group.id)}
              />
            </span>
          </li>
          );
        })}
      </ul>
      {panel.resize ? <PanelResize {...panel.resize} /> : null}
    </section>
  );
}
