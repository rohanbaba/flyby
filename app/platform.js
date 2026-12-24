// The phone app's version of web/platform.js: flights are kept in the app's
// own storage, and videos go to Photos or the share sheet. Nothing here talks
// to a server.
import { App } from '@capacitor/app';
import { Capacitor, registerPlugin, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Preferences } from '@capacitor/preferences';
import { Share } from '@capacitor/share';

// Written for this app: VideoSaver.swift and VideoSaver.java.
const VideoSaver = registerPlugin('VideoSaver');
const FOLDER = 'videos';
const CHUNK = 3 * 512 * 1024; // a multiple of 3, so base64 pieces join cleanly

export const read = async (key) => (await Preferences.get({ key })).value;

export async function write(key, value) {
  if (value === null) await Preferences.remove({ key });
  else await Preferences.set({ key, value });
}

export const onWrite = null; // an app has no second tab

// The clock and battery at the top of the screen, readable on the page's theme.
export function barsFor(theme) {
  SystemBars.setStyle({ style: theme === 'light' ? SystemBarsStyle.Light : SystemBarsStyle.Dark }).catch(() => {});
}

// Small clicks under the finger. A phone without them simply stays still.
const HAPTICS = {
  select: () => Haptics.impact({ style: ImpactStyle.Light }),
  press: () => Haptics.impact({ style: ImpactStyle.Medium }),
  success: () => Haptics.notification({ type: NotificationType.Success }),
  error: () => Haptics.notification({ type: NotificationType.Error }),
};
export const haptic = (kind) => { HAPTICS[kind]().catch(() => {}); };

// Android's back button or gesture. back() says whether it closed something;
// with nothing left to close, the app steps aside and keeps its place.
export function onBack(back) {
  App.addListener('backButton', () => {
    if (!back()) App.minimizeApp();
  });
}

// A file opened with Flyby from another app, like Gmail, Files or Flighty. The
// phone hands over a copy, which is removed once it was read.
export function onFile(opened) {
  App.addListener('appUrlOpen', async ({ url }) => {
    if (!/^(file|content):/.test(url)) return;
    try {
      const { data } = await Filesystem.readFile({ path: url });
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const name = decodeURIComponent(url.split('/').pop());
      opened(bytes, /\.\w+$/.test(name) ? name : 'that file');
    } catch {
      opened(null);
    }
    // Only the copy: iPhones put those in the app's own Inbox folder.
    if (/^file:.*\/Documents\/Inbox\//.test(url)) Filesystem.deleteFile({ path: url }).catch(() => {});
  });
}

export const SAVED = Capacitor.getPlatform() === 'ios' ? 'Saved to Photos' : 'Saved to your gallery';

const base64 = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result.slice(r.result.indexOf(',') + 1));
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

// Native code needs a real file. It is written in pieces to keep memory low,
// into the cache folder, where only the latest video is kept.
let written = null;
let writing = Promise.resolve();
// One at a time: Save and Share, tapped together, want the same file.
const toFile = (blob, name) => (writing = writing.catch(() => {}).then(() => writeOut(blob, name)));

// Phones clear the cache folder when they run out of space, so the file is
// checked every time.
const whole = (uri, blob) => Filesystem.stat({ path: uri }).then((f) => f.size === blob.size, () => false);

async function writeOut(blob, name) {
  if (written?.blob === blob && await whole(written.uri, blob)) return written.uri;
  written = null;
  const dir = { directory: Directory.Cache };
  await Filesystem.rmdir({ ...dir, path: FOLDER, recursive: true }).catch(() => {});
  const path = `${FOLDER}/${name}`;
  for (let at = 0; at < blob.size; at += CHUNK) {
    const data = await base64(blob.slice(at, at + CHUNK));
    if (at === 0) await Filesystem.writeFile({ ...dir, path, data, recursive: true });
    else await Filesystem.appendFile({ ...dir, path, data });
  }
  const { uri } = await Filesystem.getUri({ ...dir, path });
  if (!(await whole(uri, blob))) throw new Error('Could not write the video. Is the phone out of space?');
  written = { blob, uri };
  return uri;
}

export async function saveVideo(blob, name) {
  await VideoSaver.save({ path: await toFile(blob, name), name });
}

export async function shareVideo(blob, name) {
  try {
    await Share.share({ files: [await toFile(blob, name)] });
  } catch (e) {
    if (!/cancel/i.test(e.message || '')) throw e; // closing the sheet is fine
  }
}

// Not there yet. An account and a store plug in here; the Settings screen and
// plan.js pick them up by themselves.
export const account = null; // { panel(): elements for Settings }
export const store = null; // see createPlan in plan.js
