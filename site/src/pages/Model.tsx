import { type ReactNode, useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { categoryText, config } from "../config";
import { loadBundle, type ReleaseBundle, useLoaded } from "../data/load";
import * as fmt from "../format";
import type { ModelResult } from "../generated/pipeline";
import { Crest, PixelIcon, Segments } from "../ui/pixel";
import { Await, Problem } from "../ui/Status";
import { modelPath } from "./Leaderboard";

export function ModelPage() {
  const { id = "" } = useParams();
  const loaded = useLoaded(() => loadBundle(), "latest");
  return (
    <Await loaded={loaded}>
      {(bundle) => {
        const model = bundle?.release.view.models.find((m) => m.id === id);
        return bundle && model ? (
          <Profile bundle={bundle} model={model} />
        ) : (
          <Problem title={`No model called “${id}” in the latest LiveBench release.`} />
        );
      }}
    </Await>
  );
}

function Profile({ bundle, model }: { bundle: ReleaseBundle; model: ModelResult }) {
  const { release } = bundle;
  const total = release.view.models.length;
  const explanation = release.explanations?.[model.id];
  const change = fmt.rankChange(model);

  useEffect(() => {
    document.title = `${model.id} · AI Arena`;
  }, [model.id]);

  return (
    <div className="wrap page" style={{ gap: 28 }}>
      <Link to="/" className="pixel-font" style={{ fontSize: 16, textDecoration: "none", alignSelf: "flex-start" }}>
        ← Leaderboard
      </Link>

      <section className={`profile-head panel ${model.rank === 1 ? "px-gold" : "px"}`}>
        <Crest cells={model.crest} color={model.family_color} cell={18} />
        <div className="profile-id">
          <div className="chips">
            <span className={`chip ${model.tier === "S" ? "chip-gold" : ""}`}>
              {model.tier} TIER · #{model.rank} OF {total}
            </span>
            <span className="chip" style={{ color: model.family_color }}>
              {model.model_type.toUpperCase()}
            </span>
            {model.tied && <span className="chip gold">≈ TIED WITH #{model.rank - 1}</span>}
            {change.kind !== "none" && (
              <span className={`chip delta-${change.kind === "new" ? "up" : change.kind}`}>
                {change.kind === "new"
                  ? "NEW THIS RELEASE"
                  : change.kind === "same"
                    ? "SAME RANK AS LAST RELEASE"
                    : `${change.text} SINCE LAST RELEASE`}
              </span>
            )}
          </div>
          <h1>{model.id}</h1>
          <p className="text-2" style={{ fontSize: 18, lineHeight: 1.5 }}>
            {model.one_liner} <span className="muted">{model.family} family.</span>
          </p>
        </div>
        <dl className="headline-stats" style={{ margin: 0 }}>
          <dt className="label">SCORE</dt>
          <dt className="label">COST / TASK</dt>
          <dt className="label">TIME / TASK</dt>
          <dd className="value main" style={{ margin: 0 }}>
            {fmt.score(model.overall)}
          </dd>
          <dd className="value" style={{ margin: 0 }}>
            {fmt.cost(model.cost_per_task)}
          </dd>
          <dd className="value" style={{ margin: 0 }}>
            {model.minutes_per_task === null ? "–" : `${model.minutes_per_task}m`}
          </dd>
        </dl>
      </section>

      <section className="profile-grid">
        <div className="facts panel px">
          <h2>In plain English</h2>
          {explanation && <p className="explanation">{explanation.text}</p>}
          {explanation?.source !== "template" && (
            <div className="facts-list">
              {facts(model, release.view.models).map((fact, i) => (
                <p key={i}>{fact}</p>
              ))}
            </div>
          )}
          {explanation && (
            <p className="source-note muted">
              {explanation.source === "llm"
                ? `Written by an AI model (${explanation.writer}) from the numbers on this page, and checked against them.`
                : "Written by code from the numbers on this page."}
            </p>
          )}
        </div>
        <div className="cats panel px">
          <h2>
            Categories{" "}
            <span className="muted" style={{ fontFamily: "var(--sans)", fontSize: 14, fontWeight: 400 }}>
              · rank among all {total} models
            </span>
          </h2>
          {release.view.categories.map((c) => {
            const value = model.scores[c.name] ?? null;
            const rank = model.field_ranks[c.name];
            const top = rank !== undefined && rank <= 2;
            const joint = model.joint_field_ranks.includes(c.name);
            return (
              <div key={c.name} className="cat-row">
                <PixelIcon name={categoryText(c.name).icon} />
                <span className={`name ${top ? "gold" : ""}`}>{c.name}</span>
                <span className="value">{fmt.score(value)}</span>
                <Segments value={value} count={20} highlight={top} size="lg" />
                <span className={`where ${top ? "gold" : "muted"}`}>
                  {rank === undefined ? "not tested" : `#${rank} of ${total}${joint ? " (joint)" : ""}`}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <Breakdown bundle={bundle} model={model} />
    </div>
  );
}

function Breakdown({ bundle, model }: { bundle: ReleaseBundle; model: ModelResult }) {
  const breakdown = bundle.release.breakdown;
  if (!breakdown) return null;
  const cards = bundle.release.view.categories.flatMap((c) => {
    const category = breakdown[c.name];
    const scores = category?.scores[model.id];
    if (!category || !scores) return [];
    return [{ name: c.name, parts: category.parts.map((p) => ({ ...p, value: scores[p.name] ?? null })) }];
  });
  if (!cards.length) return null;

  return (
    <section aria-labelledby="inside-h" className="stack" style={{ gap: 14 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 14, flexWrap: "wrap" }}>
        <h2 id="inside-h" className="section-title" style={{ fontSize: 20 }}>
          Inside each category
        </h2>
        <span className="muted" style={{ fontSize: 14 }}>
          Some lines rest on only a few tasks, so a single line can swing a lot.
        </span>
      </div>
      <div className="parts-grid">
        {cards.map((card) => (
          <div key={card.name} className="parts-card panel px">
            <div className="parts-head">
              <PixelIcon name={categoryText(card.name).icon} />
              {card.name}
            </div>
            {card.parts.map((p) => (
              <div key={p.name} className="part" title={p.gloss || undefined}>
                <div className="part-line">
                  <span className="part-name">{p.name}</span>
                  <span className="part-value">
                    {p.value === null ? "–" : p.value.toFixed(0)}{" "}
                    <span className="muted">
                      · {p.tasks} {p.tasks === 1 ? "task" : "tasks"}
                    </span>
                  </span>
                </div>
                <div className="mini" aria-hidden="true">
                  <span className={p.value !== null && p.value >= 95 ? "best" : undefined} style={{ width: `${p.value ?? 0}%` }} />
                </div>
              </div>
            ))}
          </div>
        ))}
        <div className="reading">
          <strong>Reading this</strong>
          <span>
            Each line is a group of related tasks inside the category, scored 0–100. The number after the dot is how many
            tasks it covers. Hover a line for what it tests.
          </span>
          <span>Gold bars are the groups where it scored 95 or more.</span>
        </div>
      </div>
    </section>
  );
}

/** Short factual sentences built from the computed numbers only. */
function facts(model: ModelResult, field: ModelResult[]): ReactNode[] {
  const total = field.length;
  const where = (category: string) => `#${model.field_ranks[category]} of ${total}`;
  const out: ReactNode[] = [];

  const firsts = Object.entries(model.field_ranks).filter(([, r]) => r === 1).map(([c]) => c);
  const outright = firsts.filter((c) => !model.joint_field_ranks.includes(c));
  const joint = firsts.filter((c) => model.joint_field_ranks.includes(c));
  if (firsts.length) {
    const levelWith = (c: string) =>
      field.filter((m) => m.id !== model.id && m.scores[c] === model.scores[c]).map((m) => m.id);
    out.push(
      <>
        <strong>Best in the field</strong>
        {outright.length ? ` at ${fmt.listJoin(outright)}` : ""}
        {outright.length && joint.length ? ", and" : ""}
        {joint.length
          ? ` joint best at ${fmt.listJoin(joint.map((c) => `${c} (level with ${fmt.listJoin(levelWith(c))})`))}`
          : ""}
        .
      </>,
    );
  }

  const rules = config.model_types;
  if (model.model_type === "All-rounder") {
    out.push(
      <>
        <strong>Why “all-rounder”:</strong> it scores {rules.all_rounder_min_overall} or more overall and no category
        lags far behind its others. Its relative best is {model.best_category} ({where(model.best_category)}).
      </>,
    );
  } else if (model.model_type === "Entry-level") {
    out.push(
      <>
        <strong>Why “entry-level”:</strong> its overall score is under {rules.specialist_min_overall}, below most of the
        field. Its strongest category is {model.best_category} ({where(model.best_category)}).
      </>,
    );
  } else {
    out.push(
      <>
        <strong>Why “{model.model_type.toLowerCase()}”:</strong> {model.best_category} is where it beats the field by
        the most, compared with its other categories: {where(model.best_category)} there.
      </>,
    );
  }

  const weak = model.weakest_category;
  out.push(
    <>
      <strong>Relative weak spot:</strong> {weak} ({fmt.score(model.scores[weak])}, {where(weak)}).
    </>,
  );

  const neighbour = field.find((m) => m.rank === (model.rank === 1 ? 2 : model.rank - 1));
  if (neighbour) {
    const parts: string[] = [];
    if (model.cost_per_task !== null && neighbour.cost_per_task !== null)
      parts.push(`${fmt.cost(model.cost_per_task)} vs ${fmt.cost(neighbour.cost_per_task)} a task`);
    if (model.minutes_per_task !== null && neighbour.minutes_per_task !== null)
      parts.push(`${model.minutes_per_task} vs ${neighbour.minutes_per_task} minutes`);
    if (parts.length)
      out.push(
        <>
          <strong>Next to #{neighbour.rank} </strong>
          <Link to={modelPath(neighbour.id)}>{neighbour.id}</Link>: {fmt.listJoin(parts)}.
        </>,
      );
  }
  return out;
}
