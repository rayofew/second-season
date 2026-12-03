import { createContext, useContext } from 'react';
import type { Game } from './store/firestore.ts';

/**
 * Which game somebody is in, said loudly.
 *
 * Ray: "how do people switch between the 50 and 250 easily", and then, from the mockups, "do A plus
 * B": a big switch under the title on every page, and each game its own color — green for Low
 * Stakes, gold for High — on the switch, the current menu button and a strip along the top of the
 * page. Somebody in both games sets two lineups, and the color is there so nobody saves one into the
 * other without noticing.
 *
 * Low and High are worked out, not typed: the real games (not the rehearsal) ranked by buy-in. With
 * exactly two that is Low and High; with any other number each game keeps its own name and no color,
 * because "low" and "high" stop meaning anything.
 */

export type Tone = 'low' | 'high' | 'plain';

export interface StakesLook {
  /** "High Stakes", or the game's own name when there is no pair to rank. */
  label: string;
  tone: Tone;
  buyIn: number | null;
}

export function stakesLooks(games: readonly Game[], buyIns: Record<string, number | undefined>): Record<string, StakesLook> {
  const real = games.filter((game) => !game.id.startsWith('rehearsal'));
  const ranked = [...real].sort((a, b) => (buyIns[a.id] ?? Infinity) - (buyIns[b.id] ?? Infinity));
  const paired = ranked.length === 2;
  return Object.fromEntries(games.map((game) => {
    const at = ranked.findIndex((each) => each.id === game.id);
    const tone: Tone = paired && at >= 0 ? (at === 0 ? 'low' : 'high') : 'plain';
    const label = tone === 'low' ? 'Low Stakes' : tone === 'high' ? 'High Stakes' : game.name;
    return [game.id, { label, tone, buyIn: buyIns[game.id] ?? null }];
  }));
}

const StakesContext = createContext<StakesLook | null>(null);
export const StakesProvider = StakesContext.Provider;
/** The game on screen as Low or High Stakes, for pages that want to say so. */
export const useStakes = (): StakesLook | null => useContext(StakesContext);

const money = (amount: number) => `$${Math.round(amount).toLocaleString()}`;

export function GameSwitch({ games, current, looks, pick }: {
  games: readonly Game[];
  current: string;
  looks: Record<string, StakesLook>;
  pick: (id: string) => void;
}) {
  if (games.length < 2) return null;
  // Low first, then High, then anything else (the owner's rehearsal) at the end.
  const order = (game: Game) => ({ low: 0, high: 1, plain: 2 })[looks[game.id]?.tone ?? 'plain'];
  const sorted = [...games].sort((a, b) => order(a) - order(b));
  return (
    <div className="gameswitch" role="group" aria-label="Which game">
      {sorted.map((game) => {
        const look = looks[game.id];
        return (
          <button
            key={game.id}
            className={`tone-${look?.tone ?? 'plain'}`}
            aria-pressed={game.id === current}
            onClick={() => { if (game.id !== current) pick(game.id); }}
          >
            <span>{look?.label ?? game.name}</span>
            {look?.buyIn ? <small>{money(look.buyIn)}</small> : null}
            {!game.enabled && <small>hidden</small>}
          </button>
        );
      })}
    </div>
  );
}
