/** Back chevron + title, the way Ischys' own pushed screens do it. */
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackChevronLeftIcon } from '../../components/icons';
import { color, font, themed } from '../../theme/tokens';
import { useThemed } from '../../theme/ThemeProvider';

export function ScreenHeader({ title }: { title: string }) {
  useThemed();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
      <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
        <BackChevronLeftIcon color={color.text1} strokeWidth={2.4} />
      </Pressable>
      <Text style={styles.title}>{title}</Text>
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 12 },
    title: { fontFamily: font.displayBold, fontSize: 22, color: color.text1 },
  }),
);
