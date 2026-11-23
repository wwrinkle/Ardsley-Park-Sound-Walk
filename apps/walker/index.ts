// The audio environment first: on a device, Tone.js needs Web Audio globals and its context before it loads.
import './src/audioEnvironment';
import { registerRootComponent } from 'expo';

import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
