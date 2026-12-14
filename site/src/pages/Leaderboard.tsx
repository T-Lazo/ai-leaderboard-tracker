import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { categoryText, config, inDisplayOrder, resolvePreset } from "../config";
import { readEvents } from "../data/events";
import { loadBundle, type ReleaseBundle, useLoaded } from "../data/load";
import * as fmt from "../format";
import type { Category, ModelResult, Standing } from "../generated/pipeline";
import { standings } from "../ranking/standings";
import { Clash } from "../ui/clash";
import { Dethrone } from "../ui/dethrone";
import { NightSky } from "../ui/night";
import { Petals, Reign } from "../ui/reign";
import { rumble } from "../ui/fx";
import { Crest, PixelIcon, TierTile } from "../ui/pixel";
import { TiltCard, usePointer } from "../ui/tilt";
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
  const { models } = release.view;
  const categories = useMemo(() => inDisplayOrder(release.view.categories), [release.view.categories]);
  // the chosen weights live in the address (?weights=coding), so Back returns to the same ordering
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const preset = resolvePreset(params.get("weights"));
  const presetId = preset.id;
  const fromSearch = presetId === "official" ? "" : location.search;
  const setPresetId = (id: string) =>
    setParams(id === "official" ? {} : { weights: id }, { replace: true, preventScrollReset: true });
  const byId = useMemo(() => new Map(models.map((m) => [m.id, m])), [models]);
  const ranking = useMemo(() => standings(categories, models, preset, config), [categories, models, preset]);
  const groups = useMemo(() => groupByTier(ranking, byId), [ranking, byId]);

  useEffect(() => {
    document.title = "AI Arena · LiveBench results, made readable";
  }, []);

  return (
    <div className="wrap page">
      <section className="hero">
        <NightSky />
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
        <Headline bundle={bundle} fromSearch={fromSearch} />
      </section>

      <section aria-labelledby="cats-h" className="stack">
        <h2 id="cats-h" className="section-title">
          The {categories.length} categories <small>· each is a LiveBench test suite, scored 0–100</small>
        </h2>
        <div className="cat-grid">
          {categories.map((c) => {
            const text = categoryText(c.name);
            return (
              <TiltCard key={c.name} className="cat-card panel px">
                <div className="cat-card-head">
                  <PixelIcon name={text.icon} cell={4} />
                  {c.name}
                </div>
                <p>{text.description}</p>
              </TiltCard>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="focus-h" className="stack focus">
        <h2 id="focus-h" className="section-title">
          What matters to you?
        </h2>
        <div className="segmented" role="group" aria-label="Ranking weights">
          {config.presets.map((p) => (
            <button
              key={p.id}
              type="button"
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
        <p className="legend">
          “≈ tied” means within {config.tie_line} point of the model above: LiveBench runs each test once, so we can't
          call a winner. <span className="gold">Gold glow</span> marks the top {fmt.GLOW_PLACES} scores, and the top{" "}
          {fmt.GLOW_PLACES} in each category across all {models.length} models: brightest for #1, fading down to #
          {fmt.GLOW_PLACES}.
        </p>
      </section>

      <section aria-label="Leaderboard">
        <Table categories={categories} groups={groups} fromSearch={fromSearch} />
        <Cards categories={categories} groups={groups} fromSearch={fromSearch} />
      </section>
    </div>
  );
}

function Headline({ bundle, fromSearch }: { bundle: ReleaseBundle; fromSearch: string }) {
  const { release } = bundle;
  const events = readEvents(release.events);
  const leader = events.leader;
  const top = release.view.models[0];
  const second = release.view.models[1];
  if (!top) return null;
  const to = `/releases/${release.date}`;
  const linkState = fromSearch ? { fromSearch } : undefined;

  const loser = leader ? findModel(bundle, leader.previousLeader) : undefined;
  if (leader?.kind === "new_leader" && loser) {
    return (
      <DethronedCard to={to} state={linkState} model={top} loser={loser}>
        Took #1 from {leader.previousLeader} and leads #2 by {fmt.score(leader.leadOverSecond)} points. That's a clear
        lead, not a tie.
      </DethronedCard>
    );
  }

  const lead = second ? top.overall - second.overall : null;
  if (!leader) {
    return (
      <TiltLink to={to} state={linkState} className="headline-card reigning panel px-gold">
        <Petals className="headline-petals" />
        <Reign crest={top.crest} color={top.family_color} />
        <span className="headline-body">
          <span className="headline-kicker">{bundle.previous ? "#1 this release · Still reigning" : "#1 this release"}</span>
          <span className="headline-model">{top.id}</span>
          <span className="headline-text">
            {bundle.previous
              ? `Keeps #1 from the last release${lead !== null ? `, ${fmt.score(lead)} points ahead of #2` : ""}.`
              : `Leads the first release on record${lead !== null ? ` by ${fmt.score(lead)} points` : ""}.`}
          </span>
          <span className="headline-link">Release recap →</span>
        </span>
      </TiltLink>
    );
  }

  const rival = findModel(bundle, leader.second);
  return (
    <TiltLink to={to} state={linkState} className={`headline-card panel px ${rival ? "clashing" : ""}`}>
      {rival && (
        <Clash left={{ crest: top.crest, color: top.family_color }} right={{ crest: rival.crest, color: rival.family_color }} />
      )}
      <span className="headline-body">
        <span className="headline-kicker">New #1 · Tied at the top</span>
        <span className="headline-model">{top.id}</span>
        <span className="headline-text">
          {leader.second === leader.previousLeader
            ? `Took #1 from ${leader.previousLeader}, but leads it by only ${fmt.score(leader.leadOverSecond)} points, so it's a shared lead.`
            : `Took #1 from ${leader.previousLeader}, but ${leader.second} is only ${fmt.score(leader.leadOverSecond)} points behind, so it's a shared lead.`}
        </span>
        <span className="headline-link">Release recap →</span>
      </span>
    </TiltLink>
  );
}

/** A model by id from this release, or the one before if it has left. */
export function findModel(bundle: ReleaseBundle, id: string): ModelResult | undefined {
  return bundle.release.view.models.find((m) => m.id === id) ?? bundle.previous?.view.models.find((m) => m.id === id);
}

/** The hero card as a link that turns toward the pointer wherever it is on screen. */
function TiltLink({ to, state, className, children }: { to: string; state?: { fromSearch: string }; className: string; children: ReactNode }) {
  const ref = usePointer<HTMLAnchorElement>({ follow: "screen" });
  return (
    <Link ref={ref} to={to} state={state} className={`tilt ${className}`}>
      {children}
    </Link>
  );
}

function DethronedCard({
  to,
  state,
  model,
  loser,
  children,
}: {
  to: string;
  state?: { fromSearch: string };
  model: ModelResult;
  loser: ModelResult;
  children: ReactNode;
}) {
  const card = usePointer<HTMLAnchorElement>({ follow: "screen" });
  return (
    <Link ref={card} to={to} state={state} className="tilt headline-card dethroned panel px-gold">
      <Dethrone
        winner={{ crest: model.crest, color: model.family_color }}
        loser={{ crest: loser.crest, color: loser.family_color }}
        onHit={(s) => rumble(card.current, s * 3, s * 160)}
      />
      <span className="headline-body">
        <span className="headline-kicker">New #1 · Dethroned</span>
        <span className="headline-model">{model.id}</span>
        <span className="headline-text">{children}</span>
        <span className="headline-link">Release recap →</span>
      </span>
    </Link>
  );
}

/** A model's score in one category; its place in the field sets the gold glow (see `glowLevel`). */
function CategoryValue({ model, category, cardStyle = false }: { model: ModelResult; category: Category; cardStyle?: boolean }) {
  const value = model.scores[category.name] ?? null;
  const place = model.field_ranks[category.name];
  const glow = fmt.glowLevel(place);
  const title = `${category.name}: ${fmt.score(value)}${place ? `, #${place} of the field` : ""}`;
  if (cardStyle) {
    return (
      <span title={title} className={glow ? `glow-${glow}` : undefined}>
        <PixelIcon name={categoryText(category.name).icon} cell={2} color={glow ? "var(--gold)" : "var(--muted)"} />
        <span>{value === null ? "–" : value.toFixed(0)}</span>
      </span>
    );
  }
  return <span title={title}>{fmt.score(value)}</span>;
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

const glowClass = (level: number) => (level ? `glow-${level}` : "");

/** One column heading: an icon over a name, so every heading has the same shape and they line up. */
function Head({
  icon,
  label,
  title,
  left = false,
  className,
}: {
  icon?: string;
  label: string;
  title?: string;
  left?: boolean;
  className?: string;
}) {
  return (
    <th scope="col" title={title} className={className}>
      <span className={left ? "head-cell left" : "head-cell"}>
        <span className="head-icon">{icon && <PixelIcon name={icon} />}</span>
        <span className="label">{label}</span>
      </span>
    </th>
  );
}

function Table({ categories, groups, fromSearch }: { categories: Category[]; groups: TierGroup[]; fromSearch: string }) {
  const columns = 4 + categories.length + 3; // rank, crest, model, score · categories · cost, time, change
  const minWidth = 52 + 46 + 260 + 76 * categories.length + 84 * 4;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollState, setScrollState] = useState({ left: false, right: false });
  const linkState = fromSearch ? { fromSearch } : undefined;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const sync = () => {
      const left = el.scrollLeft > 2;
      const right = el.scrollWidth - el.clientWidth - el.scrollLeft > 2;
      setScrollState((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
    };
    sync();
    el.addEventListener("scroll", sync, { passive: true });
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", sync);
      ro.disconnect();
    };
  }, [categories.length, groups.length]);

  return (
    <div
      className="board-scroll-wrap"
      data-scroll-left={scrollState.left ? "true" : undefined}
      data-scroll-right={scrollState.right ? "true" : undefined}
    >
      <div ref={scrollRef} className="board-scroll">
        <table className="board" style={{ minWidth }}>
          <colgroup>
            <col style={{ width: 52 }} />
            <col style={{ width: 46 }} />
            <col />
            <col style={{ width: 84 }} />
            {categories.map((c) => (
              <col key={c.name} style={{ width: 76 }} />
            ))}
            {[0, 1, 2].map((i) => (
              <col key={i} style={{ width: 84 }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <Head label="Rank" className="sticky-col sticky-rank" />
              <th scope="col" className="sticky-col sticky-crest">
                <span className="visually-hidden">Crest</span>
              </th>
              <Head label="Model" left className="sticky-col sticky-model" />
              <Head
                icon="sigma"
                label="Score"
                title="Weighted mean of the categories, using the weights picked above"
                className="score-col"
              />
              {categories.map((c) => (
                <Head key={c.name} icon={categoryText(c.name).icon} label={c.name} title={`${c.name}, scored 0 to 100`} />
              ))}
              <Head icon="coin" label="Cost per task" title="US dollars per task" />
              <Head icon="clock" label="Time per task" title="Minutes per task" />
              <Head icon="arrows" label="Rank change" title="Places moved since the last release" />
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
                  <td className="sticky-col sticky-rank">
                    <span className="rank">
                      {standing.rank}
                      {standing.tied && <span className="tied">≈ tied</span>}
                    </span>
                  </td>
                  <td className="sticky-col sticky-crest">
                    <Crest cells={model.crest} color={model.family_color} />
                  </td>
                  <td className="model-col sticky-col sticky-model">
                    <span className="model-cell">
                      <span className="model-line">
                        <Link to={modelPath(model.id)} state={linkState} className="model-name">
                          {model.id}
                        </Link>
                        <span className="model-meta">
                          {model.model_type} · {model.family} family
                        </span>
                      </span>
                      <span className="one-liner">{model.one_liner}</span>
                    </span>
                  </td>
                  <td className={`big-score score-col ${glowClass(fmt.glowLevel(standing.rank))}`}>{fmt.score(standing.overall)}</td>
                  {categories.map((c) => {
                    const glow = fmt.glowLevel(model.field_ranks[c.name]);
                    return (
                      <td key={c.name} className={glow ? `num glow-${glow}` : "num"}>
                        <CategoryValue model={model} category={c} />
                      </td>
                    );
                  })}
                  <td className="num">{fmt.cost(model.cost_per_task)}</td>
                  <td className="num text-2">
                    {fmt.minutes(model.minutes_per_task)}
                    {model.minutes_per_task !== null && <span className="unit"> min</span>}
                  </td>
                  <td className="delta">
                    <Delta model={model} />
                  </td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  );
}

function Cards({ categories, groups, fromSearch }: { categories: Category[]; groups: TierGroup[]; fromSearch: string }) {
  const linkState = fromSearch ? { fromSearch } : undefined;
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
            <Link key={model.id} to={modelPath(model.id)} state={linkState} className="card panel px">
              <span className="card-top">
                <span className="card-rank">{standing.rank}</span>
                <Crest cells={model.crest} color={model.family_color} cell={4} />
                <span className="id">{model.id}</span>
                <span className="card-score">{fmt.score(standing.overall)}</span>
              </span>
              <span className="card-meta">
                <span>{model.model_type}</span>
                {standing.tied && <span className="tied">≈ tied with #{standing.rank - 1}</span>}
                <span style={{ marginLeft: "auto" }}>
                  <Delta model={model} />
                </span>
              </span>
              <span className="one-liner">{model.one_liner}</span>
              <span className="card-stats">
                {categories.map((c) => (
                  <CategoryValue key={c.name} model={model} category={c} cardStyle />
                ))}
              </span>
              <span className="card-foot">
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
