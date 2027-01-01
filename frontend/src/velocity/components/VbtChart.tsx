/** A small line chart (one or two series) for the velocity section. */
import { useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Path } from 'react-native-svg';

import { color, font, themed } from '../../theme/tokens';

export type Series = { label: string; color: string; values: (number | null)[] };

type Props = {
  series: Series[];
  /** One label per point (dates). */
  labels: string[];
  fmt: (v: number) => string;
  height?: number;
};

export function VbtChart({ series, labels, fmt, height = 150 }: Props) {
  const [width, setWidth] = useState(0);
  const all = series.flatMap((s) => s.values).filter((v): v is number => v != null);
  if (all.length === 0) return null;
  const pad = { l: 8, r: 8, t: 12, b: 12 };
  let min = Math.min(...all);
  let max = Math.max(...all);
  if (max - min < 1e-6) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  min -= span * 0.1;
  max += span * 0.1;
  const n = labels.length;
  const x = (i: number) => pad.l + (n <= 1 ? (width - pad.l - pad.r) / 2 : (i / (n - 1)) * (width - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min)) * (height - pad.t - pad.b);

  return (
    <View>
      <View style={styles.legend}>
        {series.map((s) => (
          <View key={s.label} style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: s.color }]} />
            <Text style={styles.legendText}>{s.label}</Text>
          </View>
        ))}
        <Text style={styles.range}>
          {fmt(Math.min(...all))} – {fmt(Math.max(...all))}
        </Text>
      </View>
      <View style={{ height }} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 ? (
          <Svg width={width} height={height}>
            <Line x1={pad.l} x2={width - pad.r} y1={height - pad.b} y2={height - pad.b} stroke={color.hair} strokeWidth={1} />
            {series.map((s) => {
              const pts = s.values.map((v, i) => (v == null ? null : { x: x(i), y: y(v) })).filter(Boolean) as {
                x: number;
                y: number;
              }[];
              const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
              return (
                <G key={s.label}>
                  {pts.length > 1 ? <Path d={d} stroke={s.color} strokeWidth={2} fill="none" /> : null}
                  {pts.map((p, i) => (
                    <Circle key={i} cx={p.x} cy={p.y} r={3.5} fill={s.color} />
                  ))}
                </G>
              );
            })}
          </Svg>
        ) : null}
      </View>
      <View style={styles.axis}>
        <Text style={styles.axisText}>{labels[0]}</Text>
        {n > 1 ? <Text style={styles.axisText}>{labels[n - 1]}</Text> : null}
      </View>
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    legend: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6, flexWrap: 'wrap' },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    swatch: { width: 10, height: 3, borderRadius: 2 },
    legendText: { fontFamily: font.bodyMedium, fontSize: 11, color: color.text2 },
    range: { marginLeft: 'auto', fontFamily: font.monoRegular, fontSize: 11, color: color.text3 },
    axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
    axisText: { fontFamily: font.monoRegular, fontSize: 10, color: color.text3 },
  }),
);
