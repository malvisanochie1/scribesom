import { z } from 'zod';
import { isSameSecret } from '../lib/http';
import { SupabaseError, type Supabase } from '../lib/supabase';

const HOURLY_OWNER_ATTEMPTS = 10;
const SHORTEST_OWNER_CODE = 12;

export type TeamProblem =
  'not_allowed' | 'too_many' | 'owner_email_only' | 'last_admin' | 'already_added' | 'not_found';

export class TeamError extends Error {
  constructor(
    readonly problem: TeamProblem,
    readonly status: number,
  ) {
    super(problem);
    this.name = 'TeamError';
  }
}

const userSchema = z.object({ id: z.string(), email: z.string().optional() });
const memberSchema = z.object({ user_id: z.string(), email: z.string(), role: z.string() });

export interface TeamService {
  openAsOwner(email: string, ownerCode: string): Promise<{ code: string }>;
  add(accessToken: string, member: NewMember): Promise<{ code: string }>;
  createCode(accessToken: string, userId: string): Promise<{ code: string }>;
  changeRole(accessToken: string, userId: string, role: 'admin' | 'member'): Promise<void>;
  remove(accessToken: string, userId: string): Promise<void>;
}

export interface NewMember {
  email: string;
  name: string;
  role: 'admin' | 'member';
}

export function createTeamService(
  supabase: Supabase,
  supabaseUrl: string,
  ownerCode: string,
): TeamService {
  const findMembers = async (filter: string) =>
    z
      .array(memberSchema)
      .parse(await supabase.call(`/rest/v1/members?select=user_id,email,role&${filter}`));

  const identify = async (accessToken: string) => {
    const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: accessToken, Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new TeamError('not_allowed', 401);
    return userSchema.parse(await response.json());
  };

  const requireAdmin = async (accessToken: string) => {
    const { id } = await identify(accessToken);
    const [member] = await findMembers(`user_id=eq.${id}`);
    if (member?.role !== 'admin') throw new TeamError('not_allowed', 403);
  };

  /** Being on file opens nothing by itself: a session still needs the one-time code. */
  const createUser = async (email: string) => {
    try {
      return userSchema.parse(
        await supabase.call('/auth/v1/admin/users', {
          method: 'POST',
          body: { email, email_confirm: true },
        }),
      );
    } catch (error) {
      if (error instanceof SupabaseError && error.code === 'email_exists') return null;
      throw error;
    }
  };

  /** A one-time code for the admin to pass on. Making it also replaces any earlier one. */
  const makeCode = async (email: string) => {
    const link = z.object({ id: z.string(), email_otp: z.string() }).parse(
      await supabase.call('/auth/v1/admin/generate_link', {
        method: 'POST',
        body: { type: 'magiclink', email },
      }),
    );
    return { userId: link.id, code: link.email_otp };
  };

  return {
    /**
     * The owner's code starts the team, and later lets an admin back in after
     * losing a phone. It answers with the same kind of one-time code members get.
     */
    async openAsOwner(email, givenCode) {
      const isAllowed = await supabase.rpc('allow_attempt', {
        p_source: 'owner',
        p_limit: HOURLY_OWNER_ATTEMPTS,
      });
      if (isAllowed !== true) throw new TeamError('too_many', 429);
      if (ownerCode.length < SHORTEST_OWNER_CODE || !isSameSecret(givenCode, ownerCode)) {
        throw new TeamError('wrong_code', 403);
      }

      const admins = await findMembers('role=eq.admin');
      if (admins.length > 0) {
        if (!admins.some((admin) => admin.email === email)) throw new TeamError('wrong_code', 403);
        return { code: (await makeCode(email)).code };
      }
      await createUser(email);
      const { userId, code } = await makeCode(email);
      const isFirst = await supabase.rpc('claim_ownership', { p_user_id: userId, p_email: email });
      if (isFirst !== true) throw new TeamError('wrong_code', 403);
      return { code };
    },

    async add(accessToken, { email, name, role }) {
      await requireAdmin(accessToken);
      if ((await findMembers(`email=eq.${encodeURIComponent(email)}`)).length > 0) {
        throw new TeamError('already_added', 409);
      }
      await createUser(email);
      const { userId, code } = await makeCode(email);
      await supabase.call('/rest/v1/members', {
        method: 'POST',
        body: { user_id: userId, email, name, role },
        prefer: 'return=minimal',
      });
      return { code };
    },

    async createCode(accessToken, userId) {
      await requireAdmin(accessToken);
      const [member] = await findMembers(`user_id=eq.${userId}`);
      if (!member) throw new TeamError('not_found', 404);
      return { code: (await makeCode(member.email)).code };
    },

    async changeRole(accessToken, userId, role) {
      await requireAdmin(accessToken);
      const isChanged = await supabase.rpc('change_member', { p_user_id: userId, p_role: role });
      if (isChanged !== true) throw new TeamError('last_admin', 409);
    },

    async remove(accessToken, userId) {
      await requireAdmin(accessToken);
      const isRemoved = await supabase.rpc('change_member', { p_user_id: userId, p_role: null });
      if (isRemoved !== true) throw new TeamError('last_admin', 409);
      await supabase.call(`/auth/v1/admin/users/${userId}`, { method: 'DELETE' });
    },
  };
}
