// The rich view's metadata panel (docs/ARCHITECTURE.md, section 5.1), drawn from useMetadata's rows (@ardsley-park-sound-walk/walk),
// which hold all the logic. Every value is an input; an edited one is tinted with a bar at its left, and offers to
// revert to the live value, which it shows. Edits last for the session only.
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { LngLat } from '@ardsley-park-sound-walk/core';
import type { ChoiceRow, MetadataRow, NumberRow, PositionRow, UnitToggle } from '@ardsley-park-sound-walk/walk';

type Colors = { fg: string; muted: string; border: string; editedBg: string; accent: string; inputBg: string };

const LIGHT: Colors = {
  fg: '#1a1a1a',
  muted: '#6b7280',
  border: '#d1d5db',
  editedBg: '#fef3c7',
  accent: '#d97706',
  inputBg: '#fff',
};
const DARK: Colors = {
  fg: '#eee',
  muted: '#9ca3af',
  border: '#4b5563',
  editedBg: '#3b2f0b',
  accent: '#f59e0b',
  inputBg: '#1f2937',
};

export function MetadataPanel({
  rows,
  anyEdited,
  onRevertAll,
  note,
  dark,
}: {
  rows: MetadataRow[];
  anyEdited: boolean;
  onRevertAll: () => void;
  // Shown under the rows (a weather or GPS error).
  note?: string | null;
  dark: boolean;
}) {
  const c = dark ? DARK : LIGHT;
  return (
    <ScrollView style={styles.panel} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.header}>
        <Text style={[styles.title, { color: c.fg }]}>Metadata</Text>
        {anyEdited ? (
          <Pressable style={[styles.button, { borderColor: c.accent }]} onPress={onRevertAll}>
            <Text style={{ color: c.accent, fontSize: 13 }}>Revert all</Text>
          </Pressable>
        ) : null}
      </View>
      {rows.map((row) => (
        <Row key={row.id} row={row} c={c} />
      ))}
      {note ? <Text style={[styles.small, { color: c.muted }]}>{note}</Text> : null}
    </ScrollView>
  );
}

function Row({ row, c }: { row: MetadataRow; c: Colors }) {
  return (
    <View
      style={[
        styles.row,
        { borderColor: c.border },
        row.edited && { backgroundColor: c.editedBg, borderLeftColor: c.accent, borderLeftWidth: 4 },
      ]}
    >
      <View style={styles.rowHead}>
        <Text style={[styles.label, { color: c.fg }]}>
          {row.label}
          {row.edited ? <Text style={{ color: c.accent, fontWeight: '400' }}> · edited</Text> : null}
        </Text>
        {row.edited ? (
          <Pressable
            style={[styles.button, { borderColor: c.accent, opacity: row.canRevert ? 1 : 0.5 }]}
            disabled={!row.canRevert}
            onPress={row.revert}
          >
            <Text style={{ color: c.accent, fontSize: 12 }}>↺ Live: {row.live}</Text>
          </Pressable>
        ) : (
          <Text style={[styles.small, { color: c.muted }]}>live</Text>
        )}
      </View>
      {row.kind === 'number' ? <NumberInput row={row} c={c} /> : null}
      {row.kind === 'position' ? <PositionInput row={row} c={c} /> : null}
      {row.kind === 'choice' ? <ChoiceInput row={row} c={c} /> : null}
    </View>
  );
}

// A number typed as text, applied on submit or blur. Until then the live value keeps updating underneath.
function useDraft(value: string, apply: (text: string) => void) {
  // The draft remembers the value it was typed over: a new value from outside (reverted, a unit switch) drops it.
  const [draft, setDraft] = useState<{ text: string; over: string } | null>(null);
  const text = draft && draft.over === value ? draft.text : null;
  const commit = () => {
    if (text !== null && text !== value) apply(text);
    setDraft(null);
  };
  return {
    value: text ?? value,
    onChangeText: (t: string) => setDraft({ text: t, over: value }),
    onEndEditing: commit,
    onSubmitEditing: commit,
  };
}

function parseNumber(text: string): number | null {
  const n = Number(text.trim().replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(n) ? n : null;
}

function NumberInput({ row, c }: { row: NumberRow; c: Colors }) {
  const text = row.value === null ? '' : row.value.toFixed(row.decimals);
  const draft = useDraft(text, (t) => {
    const n = parseNumber(t);
    if (n !== null) row.set(n);
  });
  return (
    <View style={styles.inputLine}>
      <TextInput
        {...draft}
        style={[styles.input, { color: c.fg, borderColor: c.border, backgroundColor: c.inputBg }]}
        placeholder="—"
        placeholderTextColor={c.muted}
        keyboardType="numbers-and-punctuation"
        returnKeyType="done"
      />
      {row.units ? <UnitButton units={row.units} c={c} /> : <Text style={{ color: c.fg }}>{row.unit}</Text>}
      {row.note ? <Text style={{ color: c.muted }}>{row.note}</Text> : null}
    </View>
  );
}

// Both units on one button, the one in use highlighted; pressing switches to the other.
function UnitButton({ units, c }: { units: UnitToggle; c: Colors }) {
  return (
    <Pressable style={[styles.button, { borderColor: c.border }]} onPress={units.toggle}>
      <Text style={{ fontSize: 13 }}>
        {units.options.map((option, i) => (
          <Text key={option} style={i === units.active ? { color: c.fg, fontWeight: '700' } : { color: c.muted }}>
            {i > 0 ? ' / ' : ''}
            {option}
          </Text>
        ))}
      </Text>
    </Pressable>
  );
}

function PositionInput({ row, c }: { row: PositionRow; c: Colors }) {
  const [lng, lat] = row.value ?? [null, null];
  const set = (next: LngLat) => row.set(next);
  const latDraft = useDraft(lat === null ? '' : lat.toFixed(5), (t) => {
    const n = parseNumber(t);
    if (n !== null && lng !== null && Math.abs(n) <= 90) set([lng, n]);
  });
  const lngDraft = useDraft(lng === null ? '' : lng.toFixed(5), (t) => {
    const n = parseNumber(t);
    if (n !== null && lat !== null && Math.abs(n) <= 180) set([n, lat]);
  });
  const input = [styles.input, styles.wide, { color: c.fg, borderColor: c.border, backgroundColor: c.inputBg }];
  return (
    <View style={[styles.inputLine, styles.noWrap]}>
      <Text style={{ color: c.muted }}>lat</Text>
      <TextInput
        {...latDraft}
        style={input}
        placeholder="—"
        placeholderTextColor={c.muted}
        keyboardType="numbers-and-punctuation"
      />
      <Text style={{ color: c.muted }}>lng</Text>
      <TextInput
        {...lngDraft}
        style={input}
        placeholder="—"
        placeholderTextColor={c.muted}
        keyboardType="numbers-and-punctuation"
      />
    </View>
  );
}

function ChoiceInput({ row, c }: { row: ChoiceRow; c: Colors }) {
  return (
    <View style={styles.chips}>
      {row.options.map((option) => {
        const on = option.value === row.value;
        return (
          <Pressable
            key={option.value}
            style={[styles.chip, { borderColor: on ? c.fg : c.border, backgroundColor: on ? c.fg : 'transparent' }]}
            onPress={() => !on && row.set(option.value)}
          >
            <Text style={{ color: on ? c.inputBg : c.fg, fontSize: 13 }}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1 },
  content: { padding: 12, gap: 8 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 17, fontWeight: '700' },
  row: { borderWidth: 1, borderRadius: 8, padding: 10, gap: 8 },
  rowHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  label: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
  small: { fontSize: 12 },
  inputLine: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  input: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, minWidth: 80, fontSize: 15 },
  wide: { flex: 1, minWidth: 0 },
  noWrap: { flexWrap: 'nowrap' },
  button: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4 },
});
