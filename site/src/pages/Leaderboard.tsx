import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { categoryText, config, presetById } from "../config";
import { readEvents } from "../data/events";
import { loadBundle, type ReleaseBundle, useLoaded } from "../data/load";
import * as fmt from "../format";
import type { Category, ModelResult, Standing } from "../generated/pipeline";
import { standings } from "../ranking/standings";
import { Crest, Fx, PixelIcon, Segments, TierTile } from "../ui/pixel";
import { Await, Problem } from "../ui/Status";

export function LeaderboardPage() {
  const loaded = useLoaded(() => loadBundle(), "latest");
  return (
    <Await loaded={loaded}>
      {(bundle) => (bundle ? <Leaderboard bundle={bundle} /> : <Problem title="No LiveBench release has been loaded yet." />)}
    </Await>
  );
}

export const modelPath = (id: string) => `/models/${encodeURIComponent(id)}`;

interface Row {
  standing: Standing;
  model: ModelResult;
}

interface TierGroup {
  letter: string;
  name: string;
  rows: Row[];
}

function groupByTier(ranking: Standing[], byId: Map<string, ModelResult>): TierGroup[] {
  const groups: TierGroup[] = [];
  for (const standing of ranking) {
    const model = byId.get(standing.id);
    if (!model) continue;
    let group = groups[groups.length - 1];
    if (!group || group.letter !== standing.tier) {
      const tier = config.tiers.find((t) => t.letter === standing.tier);
      group = { letter: standing.tier, name: tier?.name ?? standing.tier, rows: [] };
      groups.push(group);
    }
    group.rows.push({ standing, model });
  }
  return groups;
}

function tierRange(group: TierGroup): string {
  const scores = group.rows.map((r) => r.standing.overall);
  const n = scores.length;
  const span = n === 1 ? fmt.score(scores[0]) : `${fmt.score(Math.min(...scores))}–${fmt.score(Math.max(...scores))}`;
  return `${n} ${n === 1 ? "model" : "models"} · ${span}`;
}

function Leaderboard({ bundle }: { bundle: ReleaseBundle }) {
  const { release } = bundle;
  const { categories, models } = release.view;
  const [presetId, setPresetId] = useState("official");
  const preset = presetById(presetId);
  const byId = useMemo(() => new Map(models.map((m) => [m.id, m])), [models]);
  const ranking = useMemo(() => standings(categories, models, preset, config), [categories, models, preset]);
  const groups = useMemo(() => groupByTier(ranking, byId), [ranking, byId]);

  useEffect(() => {
    document.title = "AI Arena · LiveBench results, made readable";
  }, []);

  return (
    <div className="wrap page">
      <section className="hero">
        <div className="hero-text">
          <p className="eyebrow">
            Latest LiveBench release · {fmt.releaseDate(release.date)} · {models.length} models
          </p>
          <h1 className="hero-title">
            Which AI is winning,
            <br />
            and at what?
          </h1>
          <p className="hero-lede">
            Every model here took the same {categories.length} categories of tests from{" "}
            <a href="https://livebench.ai">LiveBench</a>. We turn the results into a ranking you can read in a minute,
            and every real number is still on the page.
          </p>
        </div>
        <Headline bundle={bundle} />
      </section>

      <section aria-labelledby="cats-h" className="stack">
        <h2 id="cats-h" className="section-title">
          The {categories.length} categories <small>· each is a LiveBench test suite, scored 0–100</small>
        </h2>
        <div className="cat-grid">
          {categories.map((c) => {
            const text = categoryText(c.name);
            return (
              <div key={c.name} className="cat-card panel px">
                <div className="cat-card-head">
                  <PixelIcon name={text.icon} cell={4} />
                  {c.name}
                </div>
                <p>{text.description}</p>
              </div>
            );
          })}
          <div className="cat-card panel px">
            <div className="cat-card-head">
              <span className="gold" style={{ fontSize: 22, lineHeight: "28px" }} aria-hidden="true">
                ≈
              </span>
              Tied
            </div>
            <p>
              Within {config.tie_line} point of the model above. LiveBench runs each test once, so we can't call a
              winner.
            </p>
          </div>
        </div>
      </section>

      <section aria-labelledby="focus-h" className="stack" style={{ gap: 14 }}>
        <h2 id="focus-h" className="section-title">
          What matters to you?
        </h2>
        <div className="presets" role="group" aria-label="Ranking weights">
          {config.presets.map((p) => (
            <button
              key={p.id}
              type="button"
              className="pill pill-choice"
              aria-pressed={p.id === presetId}
              onClick={() => setPresetId(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
        <p className="preset-note" aria-live="polite">
          {fmt.presetNote(preset, categories)} Showing {ranking.length} of {models.length}.
        </p>
      </section>

      <section aria-label="Leaderboard">
        <Table categories={categories} groups={groups} weightsLabel={preset.weights === "livebench" ? "LiveBench weights" : "these weights"} />
        <Cards categories={categories} groups={groups} />
      </section>
    </div>
  );
}

function Headline({ bundle }: { bundle: ReleaseBundle }) {
  const { release } = bundle;
  const events = readEvents(release.events);
  const leader = events.leader;
  const top = release.view.models[0];
  const second = release.view.models[1];
  if (!top) return null;
  const to = `/releases/${release.date}`;

  if (leader?.kind === "new_leader") {
    return (
      <Link to={to} className="headline-card panel px-gold">
        <Fx name="gem" width={112} className="fx" />
        <span className="headline-body">
          <span className="headline-kicker">NEW #1 · DETHRONED!</span>
          <span className="headline-model">{leader.model}</span>
          <span className="text-2" style={{ fontSize: 15, lineHeight: 1.5 }}>
            Took #1 from {leader.previousLeader} and leads #2 by {fmt.score(leader.leadOverSecond)} points. That's a
            clear lead, not a tie.
          </span>
          <span className="pixel-font gold">Release recap →</span>
        </span>
      </Link>
    );
  }

  const lead = second ? top.overall - second.overall : null;
  return (
    <Link to={to} className="headline-card panel px">
      <span className="headline-body">
        <span className="headline-kicker">{leader ? "NEW #1 · TIED AT THE TOP" : "#1 THIS RELEASE"}</span>
        <span className="headline-model">{top.id}</span>
        <span className="text-2" style={{ fontSize: 15, lineHeight: 1.5 }}>
          {leader
            ? `Took #1 from ${leader.previousLeader}, but leads #2 by only ${fmt.score(leader.leadOverSecond)} points, so it's a shared lead.`
            : bundle.previous
              ? `Keeps #1 from the last release${lead !== null ? `, ${fmt.score(lead)} points ahead of #2` : ""}.`
              : `Leads the first release on record${lead !== null ? ` by ${fmt.score(lead)} points` : ""}.`}
        </span>
        <span className="pixel-font gold">Release recap →</span>
      </span>
    </Link>
  );
}

function CategoryValue({ model, category, cardStyle = false }: { model: ModelResult; category: Category; cardStyle?: boolean }) {
  const value = model.scores[category.name] ?? null;
  const best = category.name === model.best_category;
  if (cardStyle) {
    return (
      <span title={`${category.name}: ${fmt.score(value)}`}>
        <PixelIcon name={categoryText(category.name).icon} cell={2} color={best ? "var(--gold)" : "#8d8a80"} />
        <span className={best ? "gold" : undefined}>{value === null ? "–" : value.toFixed(0)}</span>
      </span>
    );
  }
  return (
    <span className="stat">
      <span className={best ? "gold" : undefined}>{fmt.score(value)}</span>
      <Segments value={value} highlight={best} />
    </span>
  );
}

function Delta({ model }: { model: ModelResult }) {
  const change = fmt.rankChange(model);
  return (
    <span className={`delta-${change.kind}`} title={change.label}>
      <span aria-hidden="true">{change.text}</span>
      <span className="visually-hidden">{change.label}</span>
    </span>
  );
}

function Table({ categories, groups, weightsLabel }: { categories: Category[]; groups: TierGroup[]; weightsLabel: string }) {
  const columns = 3 + categories.length + 4; // rank, crest, model · categories · cost, time, score, change
  const minWidth = 52 + 46 + 280 + 74 * categories.length + 80 + 72 + 80 + 76;
  return (
    <div className="board-scroll">
      <table className="board" style={{ minWidth }}>
        <colgroup>
          <col style={{ width: 52 }} />
          <col style={{ width: 46 }} />
          <col />
          {categories.map((c) => (
            <col key={c.name} style={{ width: 74 }} />
          ))}
          <col style={{ width: 80 }} />
          <col style={{ width: 72 }} />
          <col style={{ width: 80 }} />
          <col style={{ width: 76 }} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Rank</th>
            <th scope="col">
              <span className="visually-hidden">Crest</span>
            </th>
            <th scope="col">Model · type</th>
            {categories.map((c) => (
              <th key={c.name} scope="col">
                <span className="head-cell">
                  <PixelIcon name={categoryText(c.name).icon} />
                  <span className="label">{c.name}</span>
                </span>
              </th>
            ))}
            <th scope="col">
              <span className="head-cell">
                <span className="label">Cost</span>$ per task
              </span>
            </th>
            <th scope="col">
              <span className="head-cell">
                <span className="label">Time</span>min/task
              </span>
            </th>
            <th scope="col" className="right">
              <span className="head-cell">
                <span className="label">Score</span>
                {weightsLabel}
              </span>
            </th>
            <th scope="col" className="right">
              <span className="head-cell">
                <span className="label">Change</span>vs last release
              </span>
            </th>
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group.letter}>
            <tr className="tier-row">
              <th scope="rowgroup" colSpan={columns}>
                <span className="tier-heading">
                  <TierTile letter={group.letter} />
                  <span className="name">{group.name}</span>
                  <span className="range">{tierRange(group)}</span>
                </span>
              </th>
            </tr>
            {group.rows.map(({ standing, model }) => (
              <tr key={model.id} className="model-row">
                <td>
                  <span className="rank">
                    {standing.rank}
                    {standing.tied && <span className="tied">≈ tied</span>}
                  </span>
                </td>
                <td>
                  <Crest cells={model.crest} color={model.family_color} />
                </td>
                <td>
                  <span className="model-cell">
                    <span className="model-line">
                      <Link to={modelPath(model.id)} className="model-name">
                        {model.id}
                      </Link>
                      <span className="chip" style={{ color: model.family_color }}>
                        {model.model_type.toUpperCase()}
                      </span>
                      <span className="family">{model.family} family</span>
                    </span>
                    <span className="one-liner">{model.one_liner}</span>
                  </span>
                </td>
                {categories.map((c) => (
                  <td key={c.name}>
                    <CategoryValue model={model} category={c} />
                  </td>
                ))}
                <td className="num">{fmt.cost(model.cost_per_task)}</td>
                <td className="num text-2">{fmt.minutes(model.minutes_per_task)}</td>
                <td className="big-score">{fmt.score(standing.overall)}</td>
                <td className="delta">
                  <Delta model={model} />
                </td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

function Cards({ categories, groups }: { categories: Category[]; groups: TierGroup[] }) {
  return (
    <div className="cards">
      {groups.map((group) => (
        <div key={group.letter} className="stack" style={{ gap: 16 }}>
          <h3 className="tier-heading" style={{ padding: "4px 0 0" }}>
            <TierTile letter={group.letter} size={28} />
            <span className="name">{group.name}</span>
            <span className="range">{tierRange(group)}</span>
          </h3>
          {group.rows.map(({ standing, model }) => (
            <Link key={model.id} to={modelPath(model.id)} className="card panel px">
              <span className="card-top">
                <span className="pixel-font" style={{ fontSize: 18, minWidth: 22 }}>
                  {standing.rank}
                </span>
                <Crest cells={model.crest} color={model.family_color} cell={4} />
                <span className="id">{model.id}</span>
                <span className="pixel-font" style={{ fontSize: 22 }}>
                  {fmt.score(standing.overall)}
                </span>
              </span>
              <span className="card-meta">
                <span className="chip" style={{ color: model.family_color, fontSize: 11 }}>
                  {model.model_type.toUpperCase()}
                </span>
                {standing.tied && <span className="tied">≈ tied with #{standing.rank - 1}</span>}
                <span style={{ marginLeft: "auto" }}>
                  <Delta model={model} />
                </span>
              </span>
              <span className="one-liner" style={{ fontSize: 13 }}>
                {model.one_liner}
              </span>
              <span className="card-stats">
                {categories.map((c) => (
                  <CategoryValue key={c.name} model={model} category={c} cardStyle />
                ))}
              </span>
              <span className="family">
                {fmt.cost(model.cost_per_task)} per task · {fmt.minutes(model.minutes_per_task)} min per task ·{" "}
                {model.family} family
              </span>
            </Link>
          ))}
        </div>
      ))}
    </div>
  );
}
