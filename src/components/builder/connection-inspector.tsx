"use client";

// The inspector for a fibre or cable, and for one being drawn.

import { IconButton } from "@/components/builder/builder-icons";
import { useKeyHints } from "@/components/builder/use-key-hints";
import {
  type Connection, type ConnectionKind, CONNECTION_KIND_IDS, CONNECTION_KINDS, type BuilderComponent,
  componentById, componentDisplayName, connectionDelayPs, switchConnectionKind, clamp,
  CONNECTION_LENGTH_RANGE_M, connectionIndex,
} from "@/components/builder/types";
import { ColorField, InspectorSection, NumberField } from "@/components/builder/inspector-fields";

type ConnectionPatch = Partial<Omit<Connection, "id">>;

/** Picoseconds under a nanosecond, nanoseconds above. */
function formatDelay(picoseconds: number): string {
  return picoseconds < 1000 ? `${picoseconds.toFixed(1)} ps` : `${(picoseconds / 1000).toFixed(2)} ns`;
}

function KindChoice({ value, onChange }: { value: ConnectionKind; onChange: (kind: ConnectionKind) => void }) {
  return (
    <div className="builderChoice" role="group" aria-label="Fibre or cable">
      {CONNECTION_KIND_IDS.map((kind) => (
        <button
          key={kind}
          type="button"
          className="builderButton"
          aria-pressed={value === kind}
          onClick={() => onChange(kind)}
        >
          {CONNECTION_KINDS[kind].label}
        </button>
      ))}
    </div>
  );
}

export function endName(components: BuilderComponent[], id: string): string {
  const component = componentById(components, id);
  return component ? componentDisplayName(component) : "—";
}

export function ConnectionInspector({
  connection,
  components,
  onUpdate,
  onDelete,
}: {
  connection: Connection;
  components: BuilderComponent[];
  onUpdate: (patch: ConnectionPatch) => void;
  onDelete: () => void;
}) {
  const spec = CONNECTION_KINDS[connection.kind];
  const delay = connectionDelayPs(connection);

  return (
    <div className="builderInspector">
      <div className="builderInspector__head">
        <h2>{spec.label}</h2>
        <IconButton icon="trash" label={`Delete ${spec.label.toLowerCase()} (Delete)`} onClick={onDelete} />
      </div>
      <label className="builderField">
        <span className="builderField__label">Label</span>
        <span className="builderField__control">
          <input type="text" value={connection.label ?? ""} onChange={(event) => onUpdate({ label: event.target.value })} />
        </span>
      </label>
      <InspectorSection title="Connection">
        <p className="builderInspector__hint">
          From <strong>{endName(components, connection.from)}</strong> to <strong>{endName(components, connection.to)}</strong>
        </p>
        <p className="builderInspector__hint">Drag the tube or its middle handle to move its route around components.</p>
        <button
          type="button"
          className="builderButton"
          disabled={!connection.routeOffsetMm}
          onClick={() => onUpdate({ routeOffsetMm: undefined })}
        >
          Reset route
        </button>
        <KindChoice value={connection.kind} onChange={(kind) => onUpdate(switchConnectionKind(connection, kind))} />
      </InspectorSection>
      <InspectorSection title="Delay">
        <div className="builderFieldRow">
          <NumberField
            label="Length"
            unit="m"
            step={0.1}
            min={0}
            decimals={2}
            placeholder="unknown"
            value={connection.lengthM}
            onChange={(metres) => onUpdate({ lengthM: clamp(metres, CONNECTION_LENGTH_RANGE_M) })}
            onClear={() => onUpdate({ lengthM: undefined })}
          />
          <NumberField
            // remount on a kind switch: the field is a different quantity then
            key={connection.kind}
            label={spec.index.label}
            unit=""
            step={spec.index.step}
            min={spec.index.range[0]}
            max={spec.index.range[1]}
            decimals={Math.round(-Math.log10(spec.index.step))}
            value={connectionIndex(connection)}
            onChange={(next) => onUpdate({ [spec.index.key]: clamp(next, spec.index.range) })}
          />
        </div>
        {delay === undefined ? null : (
          <dl className="builderMetrics">
            <div>
              <dt>Delay</dt>
              <dd>{formatDelay(delay)}</dd>
            </div>
          </dl>
        )}
      </InspectorSection>
      <InspectorSection title="Appearance" collapsed>
        <ColorField label="Colour" value={connection.color} onChange={(color) => onUpdate({ color })} />
      </InspectorSection>
    </div>
  );
}

export function ConnectionDraftInspector({
  kind,
  from,
  components,
  onKindChange,
  onCancel,
}: {
  kind: ConnectionKind;
  /** the part clicked first, once there is one */
  from: string | null;
  components: BuilderComponent[];
  onKindChange: (kind: ConnectionKind) => void;
  onCancel: () => void;
}) {
  const keys = useKeyHints();
  return (
    <div className="builderInspector">
      <div className="builderInspector__head">
        <h2>New {CONNECTION_KINDS[kind].label.toLowerCase()}</h2>
      </div>
      <KindChoice value={kind} onChange={onKindChange} />
      <p className="builderInspector__hint">
        {from ? (
          <>
            From <strong>{endName(components, from)}</strong>
          </>
        ) : (
          `${keys ? "Click" : "Tap"} two parts.`
        )}
      </p>
      <div className="builderInspector__actions">
        <button type="button" className="builderButton" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
