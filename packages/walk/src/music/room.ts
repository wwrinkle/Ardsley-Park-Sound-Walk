import { FdnReverb } from 'rn-web-audio-compat/tone';

// A zone's reverb, all wet: feed it from sends and connect it to the zone's output. Only the decay differs by zone.
export const createRoom = (decay: number) => new FdnReverb({ decay, lowpass: 15000, damping: 1000, wet: 1 });
