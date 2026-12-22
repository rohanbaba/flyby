// The phone app's version of web/platform.js: flights are kept in the app's
// own storage, and videos go to Photos or the share sheet. Nothing here talks
// to a server.
import { registerPlugin, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';
import { Share } from '@capacitor/share';

// Written for this app: VideoSaver.swift and VideoSaver.java.
const VideoSaver = registerPlugin('VideoSaver');
const KEY = 'flyby.flights';
const FOLDER = 'videos';
const CHUNK = 3 * 512 * 1024; // a multiple of 3, so base64 pieces join cleanly

export async function loadFlights() {
  const { value } = await Preferences.get({ key: KEY });
  return JSON.parse(value || '[]');
}

export async function saveFlights(records) {
  if (records.length) await Preferences.set({ key: KEY, value: JSON.stringify(records) });
  else await Preferences.remove({ key: KEY });
}

// The clock and battery at the top of the screen, readable on the page's theme.
export function barsFor(theme) {
  SystemBars.setStyle({ style: theme === 'light' ? SystemBarsStyle.Light : SystemBarsStyle.Dark }).catch(() => {});
}

const base64 = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result.slice(r.result.indexOf(',') + 1));
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

// Native code needs a real file. It is written in pieces to keep memory low,
// into the cache folder, where only the latest video is kept.
let written = null;
async function toFile(blob, name) {
  if (written?.blob === blob) return written.uri;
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
