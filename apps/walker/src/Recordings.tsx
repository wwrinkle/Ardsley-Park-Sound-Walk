// The recording build's controls (outputRecording.native.ts): a REC button on the map, and the Recordings panel it
// opens: stop or start a recording, and share or delete the files. Renders nothing outside a recording build.
import { useEffect, useSyncExternalStore } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { outputRecording, type RecordingFile } from './outputRecording';

export function useRecordingState() {
  return useSyncExternalStore(outputRecording.subscribe, outputRecording.getState, outputRecording.getState);
}

const RED = '#dc2626';

export function RecordButton({ bg, fg, onPress }: { bg: string; fg: string; onPress: () => void }) {
  const { available, current } = useRecordingState();
  if (!available) return null;
  return (
    <Pressable
      style={[styles.button, { backgroundColor: bg, borderColor: current ? RED : fg }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={current ? 'Recording; open recordings' : 'Not recording; open recordings'}
    >
      <Text style={{ color: current ? RED : fg, fontSize: 12, fontWeight: '700' }}>{current ? '● REC' : 'REC'}</Text>
    </Pressable>
  );
}

const time = (ms: number) => new Date(ms).toLocaleTimeString();
const duration = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const megabytes = (bytes: number) => `${(bytes / 1e6).toFixed(1)} MB`;

export function RecordingsModal({ visible, dark, onClose }: { visible: boolean; dark: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const state = useRecordingState();
  const fg = dark ? '#f5f5f5' : '#111';
  const bg = dark ? '#111' : '#fff';
  const muted = '#9ca3af';

  // The folder is read when the panel opens, so sizes are current; the service itself tells about its own changes.
  useEffect(() => {
    if (visible) outputRecording.refresh();
  }, [visible]);

  const confirmDelete = (file: RecordingFile) =>
    Alert.alert('Delete recording?', file.name, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => outputRecording.remove(file) },
    ]);

  return (
    <Modal visible={visible} onRequestClose={onClose} animationType="slide">
      <View style={[styles.sheet, { backgroundColor: bg, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={[styles.header, { borderColor: muted }]}>
          <Text style={[styles.heading, { color: fg }]}>Recordings</Text>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={12}>
            <Text style={{ color: fg, fontSize: 16 }}>Close</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.page}>
          <View style={[styles.card, { borderColor: state.current ? RED : muted }]}>
            {state.current ? (
              <>
                <Text style={{ color: RED, fontWeight: '700' }}>● Recording since {time(state.current.startedAt)}</Text>
                <Text style={{ color: fg }}>{state.current.name}.wav</Text>
              </>
            ) : (
              <Text style={{ color: fg }}>Not recording.</Text>
            )}
            <Pressable
              style={[styles.action, { borderColor: fg }]}
              onPress={() => (state.current ? outputRecording.stop() : void outputRecording.start())}
              accessibilityRole="button"
            >
              <Text style={{ color: fg }}>{state.current ? 'Stop' : 'Start a new recording'}</Text>
            </Pressable>
            <Text style={[styles.hint, { color: muted }]}>
              Records what the speaker plays. It keeps going with the screen locked, and quitting the app keeps the
              file. Each launch starts a new one. Start on the landing screen plays a clap and marks it in the .txt
              (an Audacity label track: seconds from the start of the file).
            </Text>
            {state.error ? <Text style={{ color: RED }}>{state.error}</Text> : null}
          </View>
          {state.files.map((file) => {
            const isCurrent = state.current?.name === file.name;
            return (
              <View key={file.name} style={[styles.card, { borderColor: muted }]}>
                <Text style={{ color: fg, fontWeight: '600' }}>{file.name}</Text>
                <Text style={{ color: muted }}>
                  {duration(file.seconds)} · {megabytes(file.bytes)}
                  {isCurrent ? ' · recording' : ''}
                </Text>
                <View style={styles.actions}>
                  <Pressable
                    style={[styles.action, { borderColor: fg }]}
                    onPress={() => void outputRecording.share(file, 'wav')}
                  >
                    <Text style={{ color: fg }}>Share WAV</Text>
                  </Pressable>
                  {file.labelsUri ? (
                    <Pressable
                      style={[styles.action, { borderColor: fg }]}
                      onPress={() => void outputRecording.share(file, 'labels')}
                    >
                      <Text style={{ color: fg }}>Share markers</Text>
                    </Pressable>
                  ) : null}
                  {isCurrent ? null : (
                    <Pressable style={[styles.action, { borderColor: RED }]} onPress={() => confirmDelete(file)}>
                      <Text style={{ color: RED }}>Delete</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  button: {
    height: 36,
    minWidth: 44,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheet: { flex: 1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  heading: { fontSize: 18, fontWeight: '600' },
  page: { padding: 16, gap: 12 },
  card: { borderWidth: 1, borderRadius: 8, padding: 12, gap: 6 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6, alignSelf: 'flex-start' },
  hint: { fontSize: 12 },
});
