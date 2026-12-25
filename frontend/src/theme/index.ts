import { Easing } from 'react-native-reanimated';

export { fonts, palette } from './tokens';

export const motion = {
  easeOut: Easing.bezier(0.22, 1, 0.36, 1),
  easeInOut: Easing.bezier(0.65, 0, 0.35, 1),
  appearMs: 700,
  staggerMs: 90,
  pressInMs: 200,
  pressOutMs: 440,
};
