// Browsers only start Web Audio from a user gesture. Firefox can say whether this page is exempt; elsewhere assume not,
// and show the Start screen.
export function audioNeedsGesture(): boolean {
  const nav = navigator as Navigator & { getAutoplayPolicy?: (type: 'audiocontext') => string };
  return nav.getAutoplayPolicy ? nav.getAutoplayPolicy('audiocontext') !== 'allowed' : true;
}
