import { z } from 'zod';
import { callFunction, callServer } from '@/lib/server';

export const memberSchema = z.object({
  user_id: z.string(),
  email: z.string(),
  name: z.string(),
  role: z.enum(['admin', 'member']),
});
export const churchSchema = z.object({ name: z.string(), usual_teacher: z.string() });

const problemSchema = z.object({
  id: z.number(),
  created_at: z.string(),
  place: z.string(),
  detail: z.string(),
  user_id: z.string().nullable(),
});

export type Member = z.infer<typeof memberSchema>;
export type Role = Member['role'];
export type Problem = z.infer<typeof problemSchema>;

export async function fetchMembers(): Promise<Member[]> {
  return z
    .array(memberSchema)
    .parse(await callServer('/rest/v1/members?select=user_id,email,name,role&order=created_at'));
}

export async function fetchChurch(): Promise<z.infer<typeof churchSchema>> {
  const rows = await callServer('/rest/v1/church?select=name,usual_teacher');
  return z.array(churchSchema).min(1).parse(rows)[0];
}

export async function saveChurch(changes: z.infer<typeof churchSchema>): Promise<void> {
  await callServer('/rest/v1/church?id=is.true', { method: 'PATCH', body: changes });
}

const codeSchema = z.object({ code: z.string() });

/** Adds a person and returns the one-time code to send them. */
export async function addMember(member: { email: string; name: string; role: Role }) {
  return codeSchema.parse(await callFunction('team', { action: 'add', ...member })).code;
}

export async function createCode(userId: string): Promise<string> {
  return codeSchema.parse(await callFunction('team', { action: 'code', userId })).code;
}

export async function changeRole(userId: string, role: Role): Promise<void> {
  await callFunction('team', { action: 'role', userId, role });
}

export async function removeMember(userId: string): Promise<void> {
  await callFunction('team', { action: 'remove', userId });
}

export async function fetchProblems(): Promise<Problem[]> {
  return z
    .array(problemSchema)
    .parse(await callServer('/rest/v1/problems?select=*&order=id.desc&limit=100'));
}

export async function clearProblems(newestId: number): Promise<void> {
  await callServer(`/rest/v1/problems?id=lte.${newestId}`, { method: 'DELETE' });
}
