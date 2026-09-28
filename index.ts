// rn-strudel's environment first: Web Audio globals plus the browser stubs Strudel's packages touch on import.
import 'rn-strudel/environment';
import { registerRootComponent } from 'expo';

import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
