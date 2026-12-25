import { Share } from 'react-native';
import { readDiagnostics } from '@/lib/diagnostics';

export async function shareDiagnostics(): Promise<void> {
  await Share.share({ title: 'Scribesom problem report', message: await readDiagnostics() });
}
