import { Gesture } from 'react-native-gesture-handler';
import {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

const SWIPE_THRESHOLD = -80;
const FLING_VELOCITY = -600;

/** Left-swipe (or fast fling) advances the review queue; the card springs
 *  back to center either way. The gesture is recreated every render so
 *  onSwipeLeft is always the latest callback. */
export function useReviewGestures(onSwipeLeft: () => void) {
  const translateX = useSharedValue(0);

  const panGesture = Gesture.Pan()
    .activeOffsetX([-12, 12])
    .failOffsetY([-16, 16])
    .onUpdate((event) => {
      translateX.value = event.translationX;
    })
    .onEnd((event) => {
      if (event.translationX < SWIPE_THRESHOLD || event.velocityX < FLING_VELOCITY) {
        runOnJS(onSwipeLeft)();
      }
      translateX.value = withSpring(0);
    });

  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  return { panGesture, cardStyle };
}
