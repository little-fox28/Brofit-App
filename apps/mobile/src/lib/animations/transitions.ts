import { motionTokens } from '@brofit/ui-tokens';
import { FadeIn, LinearTransition } from 'react-native-reanimated';

/**
 * Shared UI-thread sliding pill & fade-in transitions used across `Navbar` and `SegmentedControl`
 * so tab switches and segmented state toggles share identical spring physics.
 */
export const TAB_PILL_LAYOUT_TRANSITION = LinearTransition.springify(280).dampingRatio(0.94);
export const TAB_CONTENT_FADE_IN = FadeIn.duration(motionTokens.fadeInMs);
