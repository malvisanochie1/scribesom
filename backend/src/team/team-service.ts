import { z } from 'zod';
import { SupabaseError, type Supabase } from '../lib/supabase';

const HOURLY_CODES_PER_EMAIL = 5;
const HOURLY_CODES_PER_ADDRESS = 30;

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
  start(email: string, address: string): Promise<void>;
  claim(accessToken: string): Promise<boolean>;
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

export function createTeamService(supabase: Supabase, supabaseUrl: string): TeamService {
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

  const emailCode = (email: string) =>
    supabase.call('/auth/v1/otp', { method: 'POST', body: { email, create_user: false } });

  return {
    /**
     * Emails a code to an admin. Everyone else hears nothing, and the reply is the
     * same for all, so it never reveals who is on the team. Before the team exists,
     * the mail service itself only delivers to the owner of the project.
     */
    async start(email, address) {
      const isAllowed =
        (await supabase.rpc('allow_attempt', {
          p_source: `address:${address}`,
          p_limit: HOURLY_CODES_PER_ADDRESS,
        })) === true &&
        (await supabase.rpc('allow_attempt', {
          p_source: `email:${email}`,
          p_limit: HOURLY_CODES_PER_EMAIL,
        })) === true;
      if (!isAllowed) throw new TeamError('too_many', 429);

      const hasTeam = (await findMembers('limit=1')).length > 0;
      if (hasTeam) {
        const [member] = await findMembers(`email=eq.${encodeURIComponent(email)}`);
        if (member?.role === 'admin') await emailCode(email).catch(() => {});
        return;
      }

      const created = await createUser(email);
      try {
        await emailCode(email);
      } catch (error) {
        if (created) {
          await supabase.call(`/auth/v1/admin/users/${created.id}`, { method: 'DELETE' });
        }
        if (!(error instanceof SupabaseError)) throw error;
        if (error.status === 429) throw new TeamError('too_many', 429);
        if (error.code === 'email_address_not_authorized') {
          throw new TeamError('owner_email_only', 403);
        }
        throw error;
      }
    },

    async claim(accessToken) {
      const { id, email } = await identify(accessToken);
      if (!email) return false;
      return (await supabase.rpc('claim_ownership', { p_user_id: id, p_email: email })) === true;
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
