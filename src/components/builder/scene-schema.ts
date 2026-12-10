export const CURRENT_SCHEMA_VERSION = 1;

type SceneJson = Record<string, unknown>;
type Migration = (scene: SceneJson) => SceneJson;

// Keys name the source version; each migration upgrades it by one.
const migrations: Readonly<Partial<Record<number, Migration>>> = {};

export function migrateSceneSchema(scene: SceneJson):
  | { ok: true; scene: SceneJson }
  | { ok: false; error: string } {
  let version = scene.schemaVersion === undefined ? 1 : scene.schemaVersion;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    return { ok: false, error: 'The setup has an invalid "schemaVersion": it must be a positive integer.' };
  }
  if (version > CURRENT_SCHEMA_VERSION) {
    return { ok: false, error: "This setup was made with a newer version of quop and cannot be loaded here." };
  }

  let migrated = { ...scene, schemaVersion: version };
  while (version < CURRENT_SCHEMA_VERSION) {
    const migrate = migrations[version];
    if (!migrate) return { ok: false, error: `This setup cannot be upgraded from schema version ${version}.` };
    migrated = { ...migrate(migrated), schemaVersion: ++version };
  }
  return { ok: true, scene: { ...migrated, schemaVersion: CURRENT_SCHEMA_VERSION } };
}
