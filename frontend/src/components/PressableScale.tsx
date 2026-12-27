/**
 * A Pressable that scales down the instant it's pressed and springs back on
 * release — feedback on pointer-*down*, not touch-up (apple-design §1). Going
 * down is critically damped (instant, no wobble); the release carries a little
 * bounce, because a physical rebound should (§4).
 *
 * Built on React Native's own `Animated` with the native driver, not Reanimated.
 * On Android, Reanimated keeps the last `transform` it wrote for every view it
 * animated, and re-applies all of them synchronously on each event dispatched
 * during a draw pass. react-native-svg dispatches one such event per path as it
 * first draws. A view that has gone (a list row filtered out by a search) stays
 * in that set until a later commit clears it, and every attempt to update it
 * throws and logs a stack trace on the main thread. With a screen of SVG
 * avatars mounting at once, that was ~600 failed updates in under a second and
 * an ANR in the exercise picker (#186). A press scale needs none of
 * Reanimated's machinery, and the native driver keeps its own per-view state
 * that goes away with the view.
 */
import { useRef, type ReactNode } from 'react';
import { Animated, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { useThemed } from '../theme/ThemeProvider';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// Spring constants for a unit mass, from damping ratio ζ and angular frequency
// ω (stiffness = ω², damping = 2ζω). They settle in about 4/(ζω) seconds.
// Down: ζ = 1, ω ≈ 33 → ~120ms, no overshoot.
const PRESS_IN = { stiffness: 1100, damping: 66, mass: 1 };
// Up: ζ = 0.7, ω ≈ 22 → ~260ms, a small rebound.
const PRESS_OUT = { stiffness: 480, damping: 31, mass: 1 };

type Props = Omit<PressableProps, 'style'> & {
  /** How far to scale while pressed (0.96 = subtle). */
  activeScale?: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

export function PressableScale({
  activeScale = 0.96,
  style,
  children,
  onPressIn,
  onPressOut,
  ...rest
}: Props) {
  useThemed();
  const scale = useRef(new Animated.Value(1)).current;

  const springTo = (toValue: number, config: typeof PRESS_IN) =>
    Animated.spring(scale, { toValue, ...config, useNativeDriver: true }).start();

  return (
    <AnimatedPressable
      {...rest}
      style={[style, { transform: [{ scale }] }]}
      onPressIn={(e) => {
        springTo(activeScale, PRESS_IN);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        springTo(1, PRESS_OUT);
        onPressOut?.(e);
      }}
    >
      {children}
    </AnimatedPressable>
  );
}
