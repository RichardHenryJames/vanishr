import type { PlanDetail, UserSummary } from '@irl/shared';

/** The optimistic result of replacing my approval votes with `ids`. */
export function applyVotes(plan: PlanDetail, ids: string[], me: UserSummary): PlanDetail {
  return {
    ...plan,
    options: plan.options.map((o) => {
      const want = ids.includes(o.id);
      if (want === o.votedByMe) return o;
      return {
        ...o,
        votedByMe: want,
        votes: Math.max(0, o.votes + (want ? 1 : -1)),
        voters: want ? [...o.voters.filter((v) => v.id !== me.id), me] : o.voters.filter((v) => v.id !== me.id),
      };
    }),
  };
}

/** The most approved option(s). Empty when nobody has voted. */
export function leaders(plan: Pick<PlanDetail, 'options'>): string[] {
  const best = Math.max(0, ...plan.options.map((o) => o.votes));
  return best === 0 ? [] : plan.options.filter((o) => o.votes === best).map((o) => o.id);
}
