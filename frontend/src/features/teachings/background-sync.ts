import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { reportError } from '@/lib/diagnostics';
import { useAuth } from '../auth/auth.store';
import { hurryOutbox } from './outbox';
import { useTeachings } from './teachings.store';

/** The name stays as it was, so phones that already know this task keep running it. */
const TASK_NAME = 'prepare-waiting-notes';
const INTERVAL_MINUTES = 30;

/** Lets the phone send waiting recordings on its own, even when the app is closed. */
if (Platform.OS !== 'web') {
  TaskManager.defineTask(TASK_NAME, async () => {
    try {
      if (!useAuth.getState().isLoaded) await useAuth.getState().load();
      if (!useTeachings.getState().isLoaded) await useTeachings.getState().load();
      await hurryOutbox();
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch (error) {
      reportError('background sync', error);
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

export async function registerBackgroundSync(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await BackgroundTask.registerTaskAsync(TASK_NAME, { minimumInterval: INTERVAL_MINUTES });
  } catch (error) {
    reportError('register background sync', error);
  }
}
