import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { defineSecret } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
import { getFirestore } from 'firebase-admin/firestore';

/**
 * A buzz on Ray's phone when somebody asks to join a game.
 *
 * Ray: "i need to figure out a way to get notified when there are people waiting to be let in", and
 * he chose a phone alert. It goes through ntfy (ntfy.sh): a free app, no account, where whoever
 * knows a channel's name gets what is posted to it. So the channel's name is the only key, and it
 * lives in Secret Manager as NTFY_TOPIC, never in this repository, which is public.
 *
 * Names only — team name and the person's name, the game, and how many are waiting. Never the
 * phone number or email on the application, which ntfy's servers have no business holding.
 *
 * Fires on a new application only. Asking again rewrites the same document, which is an update and
 * stays quiet; taking a request back and asking again is a new one and buzzes again.
 */

const NTFY_TOPIC = defineSecret('NTFY_TOPIC');
const SITE = 'https://playoffs.spiteapps.app/#commish';

export const applicationAlert = onDocumentCreated(
  { document: 'contests/{contestId}/applications/{uid}', secrets: [NTFY_TOPIC] },
  async (event) => {
    const application = event.data?.data();
    // Only a real request to join: the join form always stamps appliedAt. An email-only note the
    // site used to leave for a commissioner who merely opened a game is not one.
    if (!application?.appliedAt) return;
    const { contestId, uid } = event.params;
    const db = getFirestore();

    const [contest, games, entries, applications] = await Promise.all([
      db.doc(`contests/${contestId}`).get(),
      db.doc('site/games').get(),
      db.collection(`contests/${contestId}/entries`).select().get(),
      db.collection(`contests/${contestId}/applications`).select().get(),
    ]);
    const members = new Set(entries.docs.map((entry) => entry.id));
    // Somebody already let in who saves their details again is not waiting for anything.
    if (members.has(uid)) return;

    const listed = ((games.data()?.games ?? []) as { id: string; name: string }[]).find((game) => game.id === contestId);
    const gameName = listed?.name ?? (contest.data()?.name as string | undefined) ?? contestId;
    const waiting = applications.docs.filter((each) => !members.has(each.id)).length;
    const cap = contest.data()?.cap as number | undefined;
    const full = cap && members.size >= cap;

    const team = String(application.teamName || 'A new team');
    const person = String(application.name || '').trim();
    const body = [
      `${team}${person && person !== team ? ` (${person})` : ''} asked to join ${gameName}.`,
      `${waiting} waiting${full ? ` · the game is full at ${cap}, so this is the waitlist` : ''}.`,
    ].join(' ');

    const topic = NTFY_TOPIC.value().trim();
    if (!topic) { logger.warn('NTFY_TOPIC is empty; no alert sent'); return; }
    const response = await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, {
      method: 'POST',
      body,
      headers: {
        Title: 'Second Season: someone wants in',
        Tags: 'football',
        Click: SITE,
        Priority: 'high',
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) logger.error('ntfy refused the alert', { status: response.status, text: await response.text() });
  },
);
