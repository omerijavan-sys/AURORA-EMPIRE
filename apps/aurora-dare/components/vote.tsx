"use client";

import type { Card, Choice, Player } from "@/lib/types";
import { CardFace } from "./card";
import { Name } from "./choose";
import { Button } from "./ui";

interface Props {
  player: Player;
  card: Card;
  votes: Record<string, Choice>;
  /** Players voting from their own phones. */
  voters: Player[];
  /** The phone that runs the game can settle it. */
  canDecide: boolean;
  /** This phone's own player, when it may vote from here. */
  voterId?: string | null;
  onVote: (choice: Choice) => void;
  onDecide: (choice: Choice) => void;
  onRecord: () => void;
}

export function Vote({ player, card, votes, voters, canDecide, voterId, onVote, onDecide, onRecord }: Props) {
  const cast = voters.filter((v) => votes[v.id]);
  const passes = cast.filter((v) => votes[v.id] === "pass").length;
  const fails = cast.length - passes;
  const mine = voterId ? votes[voterId] : undefined;
  const choose = canDecide ? onDecide : onVote;
  const mayChoose = canDecide || !!voterId;
  return (
    <div className="flex flex-1 flex-col gap-5 short:gap-2">
      <Name player={player}>
        <p className="mt-2 text-2xl font-bold short:mt-1 short:text-lg">{card.kind === "dare" ? "Did they do it?" : "Do we believe that?"}</p>
      </Name>
      <CardFace card={card} compact />
      {voters.length > 0 && (
        <p className="flex items-center justify-center gap-4 font-display text-xl" data-testid="tally">
          <span className="text-green">Pass {passes}</span>
          <span className="text-pink">Fail {fails}</span>
          <span className="text-base text-mist">
            {cast.length} of {voters.length} voted
          </span>
        </p>
      )}
      <div className="mt-auto flex flex-col gap-4 short:gap-2">
        {card.kind === "dare" && (
          <button type="button" className="quiet self-center" onClick={onRecord} data-testid="vote-record">
            Film it too
          </button>
        )}
        {mayChoose ? (
          <>
            <p className="text-center text-base font-bold text-mist">
              {canDecide ? (voters.length ? "Everyone's votes decide. Tap to close the vote yourself." : "Group, shout your votes, then tap one.") : mine ? "Vote in. You can still change it." : "Your vote:"}
            </p>
            <div className="grid grid-cols-2 gap-4">
              <Button tone="green" quiet className={`!min-h-[88px] !rounded-[28px] text-3xl short:!min-h-[68px] ${mine === "pass" ? "ring-4 ring-white" : ""}`} onClick={() => choose("pass")} data-testid="pass" aria-pressed={canDecide ? undefined : mine === "pass"}>
                Pass
              </Button>
              <Button tone="pink" quiet className={`!min-h-[88px] !rounded-[28px] text-3xl short:!min-h-[68px] ${mine === "fail" ? "ring-4 ring-white" : ""}`} onClick={() => choose("fail")} data-testid="fail" aria-pressed={canDecide ? undefined : mine === "fail"}>
                Fail
              </Button>
            </div>
          </>
        ) : (
          <p className="text-center text-xl font-bold text-mist">Your friends are voting...</p>
        )}
      </div>
    </div>
  );
}
