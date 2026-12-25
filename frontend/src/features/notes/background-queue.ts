import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { reportError } from '@/lib/diagnostics';
import { useSettings } from '../settings/settings.store';
import { useTeachings } from '../teachings/teachings.store';
import { runNoteQueue } from './note-queue';

const TASK_NAME = 'prepare-waiting-notes';
const INTERVAL_MINUTES = 30;

/** Lets the phone finish waiting notes on its own, even when the app is closed. */
if (Platform.OS !== 'web') {
  TaskManager.defineTask(TASK_NAME, async () => {
    try {
      if (!useSettings.getState().isLoaded) await useSettings.getState().load();
      if (!useTeachings.getState().isLoaded) await useTeachings.getState().load();
      await runNoteQueue();
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch (error) {
      reportError('background queue', error);
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

export async function registerBackgroundQueue(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await BackgroundTask.registerTaskAsync(TASK_NAME, { minimumInterval: INTERVAL_MINUTES });
  } catch (error) {
    reportError('register background queue', error);
  }
}
