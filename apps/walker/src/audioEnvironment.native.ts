// On a device, before anything imports Tone: browser-style Web Audio globals first, then the app's one audio context
// handed to Tone. Imported first by index.ts. The browser has all of this already (audioEnvironment.ts).
import 'rn-web-audio-compat/globals';
import 'rn-web-audio-compat/tone';
