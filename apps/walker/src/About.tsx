// What the walk is and how to walk it: the landing screen before the walker (on web the project's landing page; on
// native a shorter version), and the About sheet behind ⓘ on the map, which has all of it.
import type { ReactNode } from 'react';
import { Image, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DemoVideo } from './DemoVideo';

const SOURCE_URL = 'https://github.com/wwrinkle/Ardsley-Park-Sound-Walk';
const WEB = Platform.OS === 'web';

// A still from the walk's video (public/video/): Willie Wrinkle at the park sign, cropped square.
const SIGN = require('../assets/ardsley-park-sign.jpg');
// The app icon (scripts/icons.mjs), beside the title.
const ICON = require('../assets/icon.png');

const LEAD =
  'Put your headphones in, pocket your phone and walk. A bed of noise and distant bells, louder on humid days, gives ' +
  'way to themes tied to each part of the park: organ at the sports fields, an endless melody at the playground, a ' +
  'secret theme where the deer bed down.';

const STATEMENT =
  'Ardsley Park Sound Walk is a generative composition across a 10-acre park in Montgomery County, PA. Walking plays ' +
  'the music: themes come into focus as you move, and your pace and the weather shape what you hear. Jazz musicians ' +
  'can read the same piece of music every night and give a completely different performance. Here, the thematic ' +
  'material and rules are the composition, the park and the walker are the performers.';

type Fact = { label: string; text: string };

const WHERE: Fact = {
  label: 'Where',
  text: 'Ardsley Park and its walking path, Abington Township, PA. The music plays only inside the park.',
};
const ROUTE: Fact = {
  label: 'Route',
  text: 'There is none. Start anywhere, wander, linger and walk as long as you like.',
};
const PRIVACY: Fact = {
  label: 'Privacy',
  text:
    'No account. Your location stays on your device, except for a weather lookup (Open-Meteo) with your approximate ' +
    'position.',
};
const NATIVE_LOCATION: Fact = {
  label: 'Location',
  text: 'Allow location access when asked: the music follows where you are.',
};

const LANDING_FACTS = WEB ? [WHERE, ROUTE, PRIVACY] : [WHERE, NATIVE_LOCATION];
const ABOUT_FACTS = WEB ? [WHERE, ROUTE, PRIVACY] : [WHERE, ROUTE, NATIVE_LOCATION, PRIVACY];

// The walk is made for a locked phone in a pocket, which only the apps can do: browsers stop the music when the screen
// locks or the page is hidden (gps.web.ts). So on web the callout sends walkers to the apps first, and says how to
// use the browser meanwhile. `stores` is where the apps can be had: for now a coming-soon line. Once they're published
// it becomes App Store and Google Play links (and QR codes for a desktop visitor), and could pick the right store for
// the visitor's phone from the user agent.
const CALLOUT: { title: string; paragraphs: string[]; stores?: string } = WEB
  ? {
      title: 'The full walk is in the app',
      paragraphs: [
        'The iPhone and Android apps are the complete experience: press Start, lock your phone, put it in your ' +
          'pocket and walk. The music keeps playing and follows you through the park.',
        'In this browser, tap Use my location on the map, then keep this page open with the screen on: browsers ' +
          'stop the music when the screen locks or you switch apps. Or drag the dot to hear the park from anywhere ' +
          'in the world.',
      ],
      stores: 'Coming soon to the App Store and Google Play.',
    }
  : {
      title: 'Lock your phone and walk',
      paragraphs: [
        'Bring headphones. Press Start, lock the screen and put your phone in your pocket: the music keeps playing ' +
          'and follows you through the park.',
      ],
    };

type Colors = { fg: string; muted: string; bg: string; panel: string };

export function colors(dark: boolean): Colors {
  return dark
    ? { fg: '#eee', muted: '#9ca3af', bg: '#111', panel: '#1f2937' }
    : { fg: '#1a1a1a', muted: '#6b7280', bg: '#fff', panel: '#f3f4f6' };
}

function Callout({ c }: { c: Colors }) {
  const [apps, ...rest] = CALLOUT.paragraphs;
  return (
    <View style={[styles.callout, { backgroundColor: c.panel }]}>
      <Text style={[styles.calloutTitle, { color: c.fg }]}>{CALLOUT.title}</Text>
      <Text style={[styles.body, { color: c.fg }]}>{apps}</Text>
      {/* Right under the paragraph about the apps. */}
      {CALLOUT.stores ? <Text style={[styles.stores, { color: c.fg }]}>{CALLOUT.stores}</Text> : null}
      {rest.map((text) => (
        <Text key={text} style={[styles.body, { color: c.fg }]}>
          {text}
        </Text>
      ))}
    </View>
  );
}

function Facts({ facts, c }: { facts: Fact[]; c: Colors }) {
  return (
    <View style={styles.facts}>
      {facts.map((f) => (
        <Text key={f.label} style={[styles.body, { color: c.fg }]}>
          <Text style={styles.factLabel}>{f.label}. </Text>
          {f.text}
        </Text>
      ))}
    </View>
  );
}

function Links({ onLicenses, c }: { onLicenses: () => void; c: Colors }) {
  return (
    <View style={styles.links}>
      <Pressable onPress={onLicenses} accessibilityRole="button" hitSlop={8}>
        <Text style={[styles.link, { color: c.muted }]}>Licenses</Text>
      </Pressable>
      <Text style={{ color: c.muted }}>·</Text>
      <Pressable onPress={() => void Linking.openURL(SOURCE_URL)} accessibilityRole="link" hitSlop={8}>
        <Text style={[styles.link, { color: c.muted }]}>Source code</Text>
      </Pressable>
    </View>
  );
}

function Hero({ c, children }: { c: Colors; children?: ReactNode }) {
  return (
    <>
      <View style={styles.titleRow}>
        {/* Decorative: the title beside it says the same. Sized explicitly, as on web an Image takes the asset's
            size (1024 px) otherwise. */}
        <Image source={ICON} style={styles.icon} accessible={false} />
        <Text style={[styles.title, { color: c.fg }]} accessibilityRole="header">
          Ardsley Park Sound Walk
        </Text>
      </View>
      {/* Under the title. The box keeps the photo's shape. On web an Image takes its size from the asset (1080 px) unless it's given
          one, so it fills the box explicitly. */}
      <View style={styles.photo}>
        <Image
          source={SIGN}
          style={styles.photoImage}
          resizeMode="cover"
          accessibilityLabel="Willie Wrinkle beside the Ardsley Park sign: Abington Township, Ardsley Walking Path"
        />
      </View>
      <Text style={[styles.lead, { color: c.fg }]}>{LEAD}</Text>
      {children}
    </>
  );
}

// The landing screen. Its Start button opens the walker; on web it also starts the audio, which browsers allow only
// from a click.
export function Landing({
  dark,
  starting,
  error,
  onStart,
  onLicenses,
}: {
  dark: boolean;
  starting: boolean;
  error: string | null;
  onStart: () => void;
  onLicenses: () => void;
}) {
  const insets = useSafeAreaInsets();
  const c = colors(dark);
  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={[styles.page, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 32 }]}
    >
      <View style={styles.column}>
        <Hero c={c}>
          <Pressable
            style={[styles.start, { backgroundColor: c.fg }, starting && styles.startBusy]}
            disabled={starting}
            onPress={onStart}
            accessibilityRole="button"
            accessibilityLabel="Start"
          >
            <Text style={[styles.startLabel, { color: c.bg }]}>{starting ? 'Starting…' : '▶  Start'}</Text>
          </Pressable>
          {error ? <Text style={styles.error}>{error}</Text> : null}
        </Hero>
        {/* Stopped once Start is pressed, so it never plays over the walk. */}
        <DemoVideo stopped={starting} captionColor={c.muted} />
        <Callout c={c} />
        <Facts facts={LANDING_FACTS} c={c} />
        {WEB ? <Text style={[styles.body, { color: c.fg }]}>{STATEMENT}</Text> : null}
        <Links onLicenses={onLicenses} c={c} />
      </View>
    </ScrollView>
  );
}

// Everything about the walk, from ⓘ on the map.
export function AboutModal({
  visible,
  dark,
  onClose,
  onLicenses,
}: {
  visible: boolean;
  dark: boolean;
  onClose: () => void;
  onLicenses: () => void;
}) {
  const insets = useSafeAreaInsets();
  const c = colors(dark);
  return (
    <Modal visible={visible} onRequestClose={onClose} animationType="slide">
      <View style={[styles.sheet, { backgroundColor: c.bg, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={[styles.header, { borderColor: c.muted }]}>
          <Text style={[styles.heading, { color: c.fg }]}>About</Text>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close about" hitSlop={12}>
            <Text style={{ color: c.fg, fontSize: 16 }}>Close</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={[styles.page, { paddingTop: 20, paddingBottom: 32 }]}>
          <View style={styles.column}>
            <Hero c={c} />
            <Text style={[styles.body, { color: c.fg }]}>{STATEMENT}</Text>
            <Callout c={c} />
            <Facts facts={ABOUT_FACTS} c={c} />
            <Links onLicenses={onLicenses} c={c} />
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 20, alignItems: 'center' },
  column: { width: '100%', maxWidth: 640, gap: 18 },
  photo: { width: '100%', maxWidth: 420, alignSelf: 'center', aspectRatio: 1, borderRadius: 12, overflow: 'hidden' },
  photoImage: { width: '100%', height: '100%' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  icon: { width: 52, height: 52, borderRadius: 12 },
  title: { flexShrink: 1, fontSize: 30, fontWeight: '700' },
  lead: { fontSize: 19, lineHeight: 28 },
  body: { fontSize: 16, lineHeight: 24 },
  facts: { gap: 10 },
  callout: { borderRadius: 12, padding: 16, gap: 8 },
  calloutTitle: { fontSize: 18, fontWeight: '700' },
  stores: { fontSize: 16, fontWeight: '600', fontStyle: 'italic' },
  factLabel: { fontWeight: '700' },
  start: {
    alignSelf: 'flex-start',
    borderRadius: 28,
    paddingHorizontal: 32,
    paddingVertical: 14,
  },
  startBusy: { opacity: 0.6 },
  startLabel: { fontSize: 20, fontWeight: '600' },
  error: { color: '#dc2626', fontSize: 13 },
  links: { flexDirection: 'row', gap: 10, alignItems: 'center', marginTop: 8 },
  link: { fontSize: 14, textDecorationLine: 'underline' },
  sheet: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  heading: { fontSize: 18, fontWeight: '600' },
});
