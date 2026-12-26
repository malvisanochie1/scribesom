import { z } from 'zod';
import { create } from 'zustand';
import { reportError } from '@/lib/diagnostics';
import { deviceFiles } from '@/lib/files';
import { useAuth } from '../auth/auth.store';
import { fetchChurch, fetchMembers, memberSchema, saveChurch, type Member } from './team-client';

const CACHE_NAME = 'team.json';

const cacheSchema = z.object({
  members: z.array(memberSchema),
  church: z.object({ name: z.string(), usualTeacher: z.string() }),
});

type Cache = z.infer<typeof cacheSchema>;

interface TeamState extends Cache {
  load(): Promise<void>;
  /** Reads the team again. Answers false, and signs out, when this person was removed. */
  refreshMembership(): Promise<boolean>;
  saveChurch(church: Cache['church']): Promise<void>;
  clear(): Promise<void>;
}

const EMPTY: Cache = { members: [], church: { name: '', usualTeacher: '' } };

export const useTeam = create<TeamState>()((set, get) => {
  const keep = async (cache: Cache) => {
    set(cache);
    await deviceFiles.writeRecord(CACHE_NAME, JSON.stringify(cache));
  };

  return {
    ...EMPTY,

    async load() {
      try {
        const saved = await deviceFiles.readRecord(CACHE_NAME);
        if (saved) set(cacheSchema.parse(JSON.parse(saved)));
      } catch (error) {
        reportError('load team', error);
      }
    },

    async refreshMembership() {
      const { session, forget } = useAuth.getState();
      if (!session) return false;
      const members = await fetchMembers();
      if (!members.some(({ user_id: userId }) => userId === session.user.id)) {
        await forget();
        return false;
      }
      const { name, usual_teacher: usualTeacher } = await fetchChurch();
      const fresh = { members, church: { name, usualTeacher } };
      const { members: known, church } = get();
      if (JSON.stringify(fresh) !== JSON.stringify({ members: known, church })) await keep(fresh);
      return true;
    },

    async saveChurch(church) {
      await saveChurch({ name: church.name, usual_teacher: church.usualTeacher });
      await keep({ members: get().members, church });
    },

    async clear() {
      set(EMPTY);
      await deviceFiles.deleteRecord(CACHE_NAME);
    },
  };
});

/** The signed-in person's own entry in the team. */
export function useMe(): Member | undefined {
  const userId = useAuth((state) => state.session?.user.id);
  return useTeam((state) => state.members.find(({ user_id: id }) => id === userId));
}
