// The licenses the walker ships with: the notices of its bundled assets (samples, voice clips, map data, fonts, icons,
// native SDKs) and of every npm package it runs, from licenses.json (scripts/licenses.mjs, run on npm install).
import { FlatList, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import licenses from './licenses.json';

type Item = { key: string; title: string; subtitle?: string; text: string };

const ITEMS: Item[] = [
  ...licenses.assets.map((asset, i) => ({ key: `asset-${i}`, title: asset.title, text: asset.text })),
  ...licenses.packages.map((group, i) => ({
    key: `package-${i}`,
    title: group.packages.join(', '),
    subtitle: group.license,
    text: group.text,
  })),
];

export function LicensesModal({ visible, onClose, dark }: { visible: boolean; onClose: () => void; dark: boolean }) {
  const insets = useSafeAreaInsets();
  const fg = dark ? '#eee' : '#1a1a1a';
  const bg = dark ? '#111' : '#fff';
  const muted = dark ? '#9ca3af' : '#6b7280';
  return (
    <Modal visible={visible} onRequestClose={onClose} animationType="slide">
      <View style={[styles.container, { backgroundColor: bg, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={[styles.header, { borderColor: muted }]}>
          <Text style={[styles.heading, { color: fg }]}>Licenses</Text>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close licenses" hitSlop={12}>
            <Text style={{ color: fg, fontSize: 16 }}>Close</Text>
          </Pressable>
        </View>
        <FlatList
          data={ITEMS}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <Text style={[styles.intro, { color: muted }]}>
              Ardsley Park Sound Walk is built with the sounds, map data and open-source software below.
            </Text>
          }
          renderItem={({ item }) => (
            <View style={styles.item}>
              <Text style={[styles.title, { color: fg }]}>{item.title}</Text>
              {item.subtitle ? <Text style={[styles.subtitle, { color: muted }]}>{item.subtitle}</Text> : null}
              <Text style={[styles.text, { color: fg }]}>{item.text}</Text>
            </View>
          )}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  heading: { fontSize: 18, fontWeight: '600' },
  list: { padding: 16, gap: 24 },
  intro: { fontSize: 14 },
  item: { gap: 4 },
  title: { fontSize: 15, fontWeight: '600' },
  subtitle: { fontSize: 13 },
  text: { fontSize: 11, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },
});
