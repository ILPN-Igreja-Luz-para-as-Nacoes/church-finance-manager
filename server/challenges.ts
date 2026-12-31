/** Audit challenges: questions on expenses. Nothing here ever changes the expense itself. */
import type { Actor } from './access';
import type { Context } from './finance';
import type { Row } from './types';
import { fail, text } from './validate';

const has = (actor: Actor, campusId: string, roles: string[]) =>
  actor.isAdmin || actor.roles.some((r) => r.campusId === campusId && roles.includes(r.role));

const audits = (actor: Actor, campusId: string) => has(actor, campusId, ['auditor']);
const replies = (actor: Actor, campusId: string) => has(actor, campusId, ['auditor', 'editor']);
const reads = (actor: Actor, campusId: string) => has(actor, campusId, ['auditor', 'editor', 'board']);

export async function listChallenges({ repo, actor }: Context) {
  const messages = await repo.list('ChallengeMessages');
  const expenses = new Map((await repo.list('ExpenseRecords')).map((e) => [e.id, e]));
  const categories = new Map((await repo.list('ExpenseCategories')).map((c) => [c.id, c.name]));
  const items = (await repo.list('Challenges'))
    .filter((c) => reads(actor, c.campusId))
    .map((c) => {
      const expense = expenses.get(c.expenseRecordId);
      return {
        ...c,
        expense: expense && { date: expense.date, finalAmount: expense.finalAmount, category: categories.get(expense.categoryId) ?? '?' },
        messages: messages
          .filter((m) => m.challengeId === c.id)
          .map((m) => ({ id: m.id, message: m.message, authorName: m.authorName, createdAt: m.createdAt })),
        canReply: c.status !== 'closed' && replies(actor, c.campusId),
        canClose: c.status !== 'closed' && audits(actor, c.campusId),
      };
    });
  return { items };
}

export async function openChallenge({ repo, actor, audit }: Context, body: any) {
  const expense = (await repo.list('ExpenseRecords')).find((e) => e.id === body.expenseRecordId) ?? fail(404, 'not_found');
  if (!audits(actor, expense.campusId)) fail(403, 'forbidden');
  const message = text(body.message, 1000);
  if ((await repo.list('Challenges')).some((c) => c.expenseRecordId === expense.id && c.status !== 'closed')) fail(409, 'duplicate');
  const challenge = await repo.insert('Challenges', { expenseRecordId: expense.id, campusId: expense.campusId, status: 'open' }, actor.id);
  await repo.insert('ChallengeMessages', { challengeId: challenge.id, message, authorName: actor.name }, actor.id);
  await audit('open', 'Challenge', challenge.id, null, challenge);
  return { item: challenge };
}

export async function updateChallenge({ repo, actor, audit }: Context, id: string, action: string, body: any) {
  const challenge: Row = (await repo.list('Challenges')).find((c) => c.id === id) ?? fail(404, 'not_found');
  if (challenge.status === 'closed') fail(409, 'conflict');
  if (action === 'messages') {
    if (!replies(actor, challenge.campusId)) fail(403, 'forbidden');
    await repo.insert('ChallengeMessages', { challengeId: id, message: text(body.message, 1000), authorName: actor.name }, actor.id);
    // A follow-up from an auditor reopens the question; anyone else answers it.
    await repo.update('Challenges', id, { status: audits(actor, challenge.campusId) ? 'open' : 'answered' }, null, actor.id);
    await audit('reply', 'Challenge', id, null, null);
    return { ok: true };
  }
  if (action === 'close') {
    if (!audits(actor, challenge.campusId)) fail(403, 'forbidden');
    await repo.update('Challenges', id, { status: 'closed' }, null, actor.id);
    await audit('close', 'Challenge', id, null, null);
    return { ok: true };
  }
  return fail(404, 'not_found');
}
