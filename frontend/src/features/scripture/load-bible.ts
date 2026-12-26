import { readBible, type Bible } from '@shared/scripture/bible';
import { Asset } from 'expo-asset';
import { deviceFiles } from '@/lib/files';
import kingJamesText from '../../../../shared/scripture/kjv.txt';

let bible: Promise<Bible> | null = null;

/** The King James Bible, stored in the app, so corrected references work offline. */
export function loadBible(): Promise<Bible> {
  bible ??= (async () => {
    const [asset] = await Asset.loadAsync(kingJamesText);
    return readBible(await deviceFiles.readAsset(asset.localUri ?? asset.uri));
  })();
  bible.catch(() => (bible = null));
  return bible;
}
