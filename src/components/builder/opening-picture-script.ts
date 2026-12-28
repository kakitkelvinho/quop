/**
 * What the saved picture of the table and the script that shows it agree on. The script runs before React,
 * straight from the page's HTML, so it can import nothing: everything it needs is written into its text here.
 */

/** Where the table is autosaved. The key predates scene versions 2 and 3; parseScene reads every version. */
export const SCENE_KEY = "quop.builder.scene.v1";
export const PICTURE_KEY = "quop.builder.picture.v1";
export const PICTURE_ID = "builderOpeningPicture";

/** The picture and what it was taken of. It is shown only where the live table is about to look the same. */
export type SavedPicture = {
  image: string;
  scene: string | null;
  theme: string | undefined;
  mode: string | undefined;
  widthPx: number;
  heightPx: number;
};

/** A phone's address bar slides in and out, so the height may differ by about that much. */
const HEIGHT_SLACK_PX = 120;
/** By then the live table has failed to start, and its message must not be hidden. */
const GIVE_UP_MS = 10_000;

export const showPictureScript = `
  (() => {
    try {
      const saved = JSON.parse(localStorage.getItem(${JSON.stringify(PICTURE_KEY)}));
      const { theme, mode } = document.documentElement.dataset;
      // an address with a query or a shared setup opens another view
      if (!saved || location.search || location.hash || saved.theme !== theme || saved.mode !== mode ||
        saved.scene !== localStorage.getItem(${JSON.stringify(SCENE_KEY)}) ||
        saved.widthPx !== innerWidth || Math.abs(saved.heightPx - innerHeight) > ${HEIGHT_SLACK_PX}) return;
      const picture = document.getElementById(${JSON.stringify(PICTURE_ID)});
      picture.style.backgroundImage = "url(" + saved.image + ")";
      picture.hidden = false;
      setTimeout(() => { picture.hidden = true; }, ${GIVE_UP_MS});
    } catch { /* no picture: the empty table waits instead */ }
  })();
`;
