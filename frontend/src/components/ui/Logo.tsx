import Svg, { Path, Rect } from 'react-native-svg';
import { palette } from '@/theme';

/** A page whose lines rise and fall like a voice, with a ribbon marking the place. */
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" accessibilityLabel="Scribesom">
      <Rect width={64} height={64} rx={15} fill={palette.ribbon} />
      <Path
        d="M15 32v6M23 24v22M31 17v30M39 27v16"
        stroke={palette.page}
        strokeWidth={4.5}
        strokeLinecap="round"
      />
      <Path d="M44.5 0h9v25l-4.5-4.6-4.5 4.6z" fill={palette.page} />
    </Svg>
  );
}
