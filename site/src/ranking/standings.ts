import type { Category, Config, ModelResult, Preset, Standing } from "../generated/pipeline";

export type RankInput = Pick<ModelResult, "id" | "scores" | "cost_per_task">;

export function weightsFor(categories: Category[], preset: Preset): Record<string, number> {
  const custom = preset.weights;
  return Object.fromEntries(
    categories.map((c) => [c.name, custom === "livebench" ? c.weight : (custom[c.name] ?? 1)]),
  );
}

/** Weighted mean over the categories a model has a score for, summed in the same order as the pipeline. */
export function overall(scores: RankInput["scores"], weights: Record<string, number>): number | null {
  let total = 0;
  let weightSum = 0;
  for (const [name, value] of Object.entries(scores)) {
    if (value === null) continue;
    const weight = weights[name] ?? 1;
    total += value * weight;
    weightSum += weight;
  }
  return weightSum ? total / weightSum : null;
}

/**
 * The browser's only calculation: re-rank a release for a "What matters to you?" preset.
 * Must give exactly the pipeline's `preset_standings`; the parity test holds it to that.
 */
export function standings(
  categories: Category[],
  models: RankInput[],
  preset: Preset,
  config: Config,
): Standing[] {
  const weights = weightsFor(categories, preset);
  const limit = preset.max_cost_per_task ?? null;
  const scored = models
    .filter((m) => limit === null || (m.cost_per_task !== null && m.cost_per_task < limit))
    .flatMap((m) => {
      const score = overall(m.scores, weights);
      return score === null ? [] : [{ id: m.id, score }];
    })
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  return scored.map(({ id, score }, i) => {
    const above = scored[i - 1];
    return {
      id,
      overall: score,
      rank: i + 1,
      tier: tierFor(score, config).letter,
      tied: above !== undefined && isTied(above.score, score, config),
    };
  });
}

/** Same tolerance as the pipeline, so a gap of exactly the tie line (give or take float noise) is never a tie. */
export const TIE_TOLERANCE = 1e-9;

export function isTied(above: number, score: number, config: Config): boolean {
  return above - score < config.tie_line - TIE_TOLERANCE;
}

export function tierFor(score: number, config: Config) {
  const tier = config.tiers.find((t) => t.min === null || score >= t.min);
  if (!tier) throw new Error(`no tier for ${score}; the config needs a catch-all tier`);
  return tier;
}
