import { beforeEach, describe, expect, it } from 'vitest';
import type { Supabase } from '../src/lib/supabase';
import { createTeamService } from '../src/team/team-service';

const OWNER_CODE = 'a-long-owner-code';

interface Member {
  user_id: string;
  email: string;
  role: string;
}

let members: Member[];
let isWithinLimit: boolean;

/** Answers the few calls the owner's code leads to. */
const supabase: Supabase = {
  async call(path, init) {
    if (path.startsWith('/rest/v1/members')) return members.filter(({ role }) => role === 'admin');
    if (path === '/auth/v1/admin/users') return { id: 'user-1' };
    if (path === '/auth/v1/admin/generate_link') {
      return { id: 'user-1', email_otp: '12345678', sentTo: init?.body };
    }
    throw new Error(`Unexpected call ${path}`);
  },
  async rpc(name, parameters) {
    if (name === 'allow_attempt') return isWithinLimit;
    const { p_user_id: id, p_email: email } = parameters as Record<string, string>;
    if (members.length > 0) return false;
    members.push({ user_id: id, email, role: 'admin' });
    return true;
  },
  identify: async () => null,
  download: async () => null,
};

const open = (email: string, code: string, ownerCode = OWNER_CODE) =>
  createTeamService(supabase, ownerCode).openAsOwner(email, code);

beforeEach(() => {
  members = [];
  isWithinLimit = true;
});

describe('openAsOwner', () => {
  it('starts the team, and lets the same admin back in later', async () => {
    expect(await open('owner@church.org', OWNER_CODE)).toEqual({ code: '12345678' });
    expect(members).toEqual([{ user_id: 'user-1', email: 'owner@church.org', role: 'admin' }]);
    expect(await open('owner@church.org', OWNER_CODE)).toEqual({ code: '12345678' });
  });

  it('does not let anyone else in once there is an admin', async () => {
    await open('owner@church.org', OWNER_CODE);
    await expect(open('thief@web.com', OWNER_CODE)).rejects.toMatchObject({
      problem: 'wrong_code',
    });
    expect(members).toHaveLength(1);
  });

  it.each(['', 'wrong', `${OWNER_CODE}x`, OWNER_CODE.slice(0, -1)])(
    'refuses "%s"',
    async (code) => {
      await expect(open('a@b.co', code)).rejects.toMatchObject({ problem: 'wrong_code' });
    },
  );

  it('stays shut when no code, or a short one, has been set', async () => {
    await expect(open('a@b.co', '', '')).rejects.toMatchObject({ problem: 'wrong_code' });
    await expect(open('a@b.co', 'short', 'short')).rejects.toMatchObject({ problem: 'wrong_code' });
  });

  it('stops answering after too many attempts', async () => {
    isWithinLimit = false;
    await expect(open('a@b.co', OWNER_CODE)).rejects.toMatchObject({ problem: 'too_many' });
  });
});
