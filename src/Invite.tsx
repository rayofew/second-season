import { useState } from 'react';

/**
 * "Invite a friend": one button that hands somebody the link with a line already written.
 *
 * Ray: "lets add an easy invite a friend button". On a phone it opens the phone's own share menu
 * (Messages, WhatsApp, email), so nobody copies anything; on a computer it copies the link. The link
 * opens on Rules, where a friend sees how it works and what the money is before signing up.
 *
 * Shown only while some game is still taking sign-ups. After the first lock nobody new can join, so
 * the button would only hand out a dead end.
 */

const money = (amount: number) => `$${Math.round(amount).toLocaleString()}`;

/** "$50 or $250 games", from the buy-ins of the games still open. */
function gamesLine(buyIns: number[]): string {
  const sorted = [...new Set(buyIns.filter((each) => each > 0))].sort((a, b) => a - b).map(money);
  if (sorted.length === 0) return '';
  if (sorted.length === 1) return ` ${sorted[0]} buy-in.`;
  return ` ${sorted.slice(0, -1).join(', ')} or ${sorted[sorted.length - 1]} games.`;
}

export function InviteFriend({ buyIns, compact = false }: { buyIns: number[]; compact?: boolean }) {
  const [said, setSaid] = useState<string | null>(null);
  const link = `${window.location.origin}/#rules`;
  const text = `Join me in Second Season, a playoff fantasy contest.${gamesLine(buyIns)}`;

  async function invite() {
    setSaid(null);
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Second Season', text, url: link });
        return;
      } catch (cause) {
        // Closing the share menu is not a failure; anything else falls through to copying.
        if ((cause as Error)?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${text} ${link}`);
      setSaid('Link copied. Paste it into a text or email.');
    } catch {
      setSaid(`Send them this link: ${link}`);
    }
  }

  return (
    <div className={`card invite${compact ? ' compact' : ''}`}>
      <div className="invitewords">
        <strong>{compact ? 'Want to bring a friend?' : 'Know someone who would play?'}</strong>
        {!compact && <span>Send them the link. They can read the rules and sign up themselves.</span>}
        {said && <span className="invitesaid" role="status">{said}</span>}
      </div>
      <button className="submit invitebutton" onClick={() => void invite()}>Invite a friend</button>
    </div>
  );
}
