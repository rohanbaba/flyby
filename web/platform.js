// What differs between the website and the phone app. This is the website's
// version: flights are kept in this browser, and the browser itself saves and
// shares videos.
// Both versions offer the same names; test/platform.test.js checks that.
export const read = async (key) => localStorage.getItem(key);

export async function write(key, value) {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, value);
}

export const saveVideo = null;
export const shareVideo = null;
export const barsFor = null; // the browser colors its own bars
export const haptic = () => {}; // browsers have no such thing
export const onBack = null; // the browser's own back button leaves the page
export const SAVED = 'Saved';

// Not there yet. An account and a store plug in here; the Settings screen and
// plan.js pick them up by themselves.
export const account = null; // { panel(): elements for Settings }
export const store = null; // see createPlan in plan.js
