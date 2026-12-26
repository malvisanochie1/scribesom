import { useAuth } from '../auth/auth.store';
import { useTeachings } from '../teachings/teachings.store';
import { useTeam } from './team.store';

/**
 * Leaves the team's notes behind when somebody signs out. Recordings and edits the
 * server has not received yet stay on the phone and go up at the next sign-in.
 */
export async function signOut(): Promise<void> {
  await useAuth.getState().forget();
  await useTeam.getState().clear();
  await useTeachings
    .getState()
    .replaceAll((teachings) =>
      teachings.filter(({ version, hasUnsentEdit }) => version === undefined || hasUnsentEdit),
    );
}
