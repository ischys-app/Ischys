/**
 * Every rep of one set in a table: speed, peak, range, where peak speed
 * happened, duration, loss vs the fastest rep, and when. Tap a row to throw the
 * rep out (or bring it back).
 */
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, font, themed } from '../../theme/tokens';
import { useThemed } from '../../theme/ThemeProvider';
import { detailLine, repRows, summarize, summaryLine, type VelocityRep } from '../logic';

type Props = {
  visible: boolean;
  title: string;
  reps: readonly VelocityRep[] | undefined;
  onToggle?: (index: number) => void;
  onClose: () => void;
};

const COLS = [
  { key: 'n', label: '#', w: 26 },
  { key: 'mean', label: 'MEAN', w: 50 },
  { key: 'peak', label: 'PEAK', w: 50 },
  { key: 'rom', label: 'ROM', w: 44 },
  { key: 'pkh', label: 'PKH', w: 40 },
  { key: 'dur', label: 'TIME', w: 48 },
  { key: 'loss', label: 'LOSS', w: 42 },
  { key: 'at', label: 'AT', w: 38 },
] as const;

export function SetRepsSheet({ visible, title, reps, onToggle, onClose }: Props) {
  useThemed();
  const insets = useSafeAreaInsets();
  const rows = repRows(reps);
  const s = summarize(reps);
  const fastest = s?.best;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.grabber} />
        <Text style={styles.title}>{title}</Text>
        {s ? (
          <>
            <Text style={styles.summary}>{summaryLine(s)}</Text>
            <Text style={styles.sub}>{detailLine(s)}</Text>
          </>
        ) : (
          <Text style={styles.sub}>No reps count in this set.</Text>
        )}
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View>
            <View style={[styles.tr, styles.thead]}>
              {COLS.map((c) => (
                <Text key={c.key} style={[styles.th, { width: c.w }]}>
                  {c.label}
                </Text>
              ))}
            </View>
            <ScrollView style={styles.body}>
              {rows.map((r, i) => {
                const off = r.excluded || r.misread;
                const cells: Record<(typeof COLS)[number]['key'], string> = {
                  n: String(r.n),
                  mean: r.mean.toFixed(2),
                  peak: r.peak.toFixed(2),
                  rom: `${r.romCm}cm`,
                  pkh: r.pkhPct != null ? `${r.pkhPct}%` : '—',
                  dur: r.duration > 0 ? `${(r.duration / 1000).toFixed(2)}s` : '—',
                  loss: r.lossPct != null ? `${r.lossPct}%` : off ? '' : '—',
                  at: `${r.atSec}s`,
                };
                return (
                  <Pressable
                    key={i}
                    style={[styles.tr, off && styles.trOff]}
                    disabled={!onToggle || r.misread}
                    onPress={() => onToggle?.(i)}
                    accessibilityRole="button"
                    accessibilityLabel={`Rep ${r.n}, ${r.excluded ? 'thrown out, tap to keep' : 'tap to throw out'}`}
                  >
                    {COLS.map((c) => (
                      <Text
                        key={c.key}
                        style={[
                          styles.td,
                          { width: c.w },
                          c.key === 'mean' && r.mean === fastest && !off && styles.best,
                          off && styles.tdOff,
                        ]}
                      >
                        {cells[c.key]}
                      </Text>
                    ))}
                    {r.excluded ? <Text style={styles.tag}>OUT</Text> : r.misread ? <Text style={styles.tag}>MISREAD</Text> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </ScrollView>
        <Text style={styles.hint}>
          Tap a rep to throw it out (a setup move the sensor counted) or bring it back. Thrown-out reps don't count toward the
          set's reps, speed, velocity stop or charts. MEAN/PEAK in m/s · PKH: where in the range peak speed happened · TIME:
          the sensor's rep duration · AT: seconds after the first rep.
        </Text>
        <Pressable style={styles.done} onPress={onClose}>
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
    sheet: {
      backgroundColor: color.surface1,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      paddingHorizontal: 16,
      paddingTop: 8,
      maxHeight: '80%',
      gap: 6,
    },
    grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: color.text3, marginBottom: 6 },
    title: { fontFamily: font.titleSemi, fontSize: 17, color: color.text1 },
    summary: { fontFamily: font.monoMedium, fontSize: 13, color: color.text1 },
    sub: { fontFamily: font.monoRegular, fontSize: 12, color: color.text2, marginBottom: 6 },
    body: { maxHeight: 360 },
    tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.border },
    thead: { paddingVertical: 4 },
    trOff: { opacity: 0.55 },
    th: { fontFamily: font.monoMedium, fontSize: 10, color: color.text3 },
    td: { fontFamily: font.monoRegular, fontSize: 13, color: color.text1 },
    tdOff: { textDecorationLine: 'line-through', color: color.text3 },
    best: { color: color.success, fontFamily: font.monoSemi },
    tag: { fontFamily: font.monoMedium, fontSize: 10, color: color.error, marginLeft: 4 },
    hint: { fontFamily: font.bodyRegular, fontSize: 12, lineHeight: 17, color: color.text3, marginTop: 6 },
    done: { marginTop: 8, paddingVertical: 12, borderRadius: 12, alignItems: 'center', backgroundColor: color.surface3 },
    doneText: { fontFamily: font.bodyMedium, fontSize: 15, color: color.text1 },
  }),
);
