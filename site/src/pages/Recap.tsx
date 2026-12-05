import { useEffect, useRef } from "react";
import { Link, useParams } from "react-router-dom";
import { config } from "../config";
import { type ReleaseEvents, readEvents } from "../data/events";
import { loadBundle, type ReleaseBundle, useLoaded } from "../data/load";
import * as fmt from "../format";
import type { ModelResult, ReleaseEntry } from "../generated/pipeline";
import { useMotion } from "../motion";
import { Clash } from "../ui/clash";
import { Dethrone, hitTime, LAST_HIT } from "../ui/dethrone";
import { rumble, stamp } from "../ui/fx";
import { NightSky } from "../ui/night";
import { Crest, Segments } from "../ui/pixel";
import { Platform } from "../ui/platform";
import { Petals, Reign } from "../ui/reign";
import { Await, Problem } from "../ui/Status";
import { TiltCard } from "../ui/tilt";
import { findModel, modelPath } from "./Leaderboard";

export function RecapPage() {
  const { date } = useParams();
  const loaded = useLoaded(() => loadBundle(date), date ?? "latest");
  return (
    <Await loaded={loaded}>
      {(bundle) => (bundle ? <Recap bundle={bundle} /> : <Problem title={`There's no stored LiveBench release for ${date ?? "now"}.`} />)}
    </Await>
  );
}

function Recap({ bundle }: { bundle: ReleaseBundle }) {
  const { release, previous, index } = bundle;
  const models = release.view.models;
  const events = readEvents(release.events);
  const byId = new Map(models.map((m) => [m.id, m]));
  const top = models[0];
  const second = models[1];

  useEffect(() => {
    document.title = `Release recap, ${fmt.releaseDate(release.date)} · AI Arena`;
  }, [release.date]);

  if (!top) return <Problem title="This release has no models." />;
  const leader = events.leader;
  const lead = leader ? leader.leadOverSecond : second ? top.overall - second.overall : null;
  const challenger = leader ? byId.get(leader.previousLeader) : undefined;
  const previousTop = previous?.view.models.find((m) => m.id === leader?.previousLeader);

  return (
    <div className="wrap page" style={{ gap: 40 }}>
      <div className="recap-head">
        <Link to="/" className="back-link">
          ← Leaderboard
        </Link>
        <span className="eyebrow">Release recap · LiveBench, {fmt.releaseDate(release.date)}</span>
        {release.revision > 1 && <span className="chip">Updated by LiveBench after release</span>}
      </div>

      <Hero bundle={bundle} events={events} top={top} />

      {lead !== null && second && (
        <section className="recap-grid">
          {leader && challenger ? (
            <Duel winner={top} loser={challenger} loserBefore={previousTop?.overall ?? null} />
          ) : (
            <TopFive models={models} />
          )}
          <LeadMeter lead={lead} second={leader?.second ?? second.id} changed={leader !== null} />
        </section>
      )}

      <News events={events} byId={byId} />

      <section aria-labelledby="log-h" className="stack">
        <h2 id="log-h" className="section-title">
          Release log <small>· every LiveBench release AI Arena has stored</small>
        </h2>
        <ol className="release-log">
          {[...index.releases].reverse().map((r) => (
            <li key={r.date}>
              <LogRow entry={r} current={r.date === release.date} />
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function Hero({ bundle, events, top }: { bundle: ReleaseBundle; events: ReleaseEvents; top: ModelResult }) {
  const leader = events.leader;
  const loser = leader ? findModel(bundle, leader.previousLeader) : undefined;
  const dethroned = leader?.kind === "new_leader" && loser !== undefined;
  const { reduce } = useMotion();
  const hero = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (dethroned && !reduce) stamp(heading.current, hitTime(LAST_HIT) * 1000);
  }, [dethroned, reduce]);
  let title: string;
  let text: React.ReactNode;
  const name = (id: string) => <strong className="mono">{id}</strong>;

  if (leader && dethroned) {
    title = "Dethroned";
    text = (
      <>
        {top.is_new ? "A newcomer, " : ""}
        {name(leader.model)}
        {top.is_new ? "," : ""} takes #1 from the previous release's leader, {name(leader.previousLeader)}.
      </>
    );
  } else if (leader) {
    title = "Tied at the top";
    const by = fmt.score(leader.leadOverSecond);
    text =
      leader.second === leader.previousLeader ? (
        <>
          {name(leader.model)} takes #1 from {name(leader.previousLeader)}, but leads it by only {by} points: inside
          the {config.tie_line}-point tie zone, so it's a shared lead.
        </>
      ) : (
        <>
          {name(leader.model)} takes #1 from {name(leader.previousLeader)}, but {name(leader.second)} is only {by}{" "}
          points behind: inside the {config.tie_line}-point tie zone, so it's a shared lead.
        </>
      );
  } else if (bundle.previous) {
    title = "Still #1";
    const second = bundle.release.view.models[1];
    const lead = second ? top.overall - second.overall : null;
    text =
      lead !== null && second && lead <= config.tie_line ? (
        <>
          {name(top.id)} keeps the top spot from the last release, but {name(second.id)} is only {fmt.score(lead)}{" "}
          points behind: inside the {config.tie_line}-point tie zone, so it's a shared lead.
        </>
      ) : (
        <>{name(top.id)} keeps the top spot from the last release.</>
      );
  } else {
    title = "First release";
    text = <>{name(top.id)} is #1 in the first LiveBench release AI Arena has stored.</>;
  }

  const rival = leader && !dethroned ? findModel(bundle, leader.second) : undefined;
  let scene: React.ReactNode;
  // each scene's own stone stage: [width, ground height] in effect pixels
  let stage: [number, number] | null = null;
  if (dethroned && loser) {
    stage = [152, 10];
    scene = (
      <Dethrone
        winner={{ crest: top.crest, color: top.family_color }}
        loser={{ crest: loser.crest, color: loser.family_color }}
        confetti
        onHit={(s) => rumble(hero.current, s * 4, s * 180)}
      />
    );
  } else if (rival) {
    stage = [172, 12];
    scene = <Clash left={{ crest: top.crest, color: top.family_color }} right={{ crest: rival.crest, color: rival.family_color }} />;
  } else if (!leader) {
    stage = [112, 12];
    scene = (
      <>
        <Petals className="recap-petals" />
        <Reign crest={top.crest} color={top.family_color} />
      </>
    );
  } else {
    scene = <Crest cells={top.crest} color={top.family_color} cell={16} className="px" />;
  }

  return (
    <section ref={hero} className="recap-hero" aria-labelledby="recap-h">
      <NightSky />
      <div className="recap-stage" style={stage ? ({ "--ground": stage[1] } as React.CSSProperties) : undefined}>
        {stage && <Platform width={stage[0]} />}
        {scene}
      </div>
      <div className="recap-copy">
        <h1 id="recap-h" ref={heading} className="recap-title">
          {title}
        </h1>
        <p className="recap-text">{text}</p>
      </div>
    </section>
  );
}

const OUTCOMES: Record<ReleaseEntry["outcome"], string> = {
  first: "First release",
  held: "Still #1",
  new_leader: "Dethroned",
  shared_lead: "Tied at the top",
};

/** One release in the log: when, who was #1 and how they got there, and how many models took part. */
function LogRow({ entry, current }: { entry: ReleaseEntry; current: boolean }) {
  const { leader } = entry;
  return (
    <Link
      to={`/releases/${entry.date}`}
      className={`log-row panel ${current ? "px-gold" : "px"}`}
      aria-current={current ? "page" : undefined}
    >
      <span className="log-date">{fmt.releaseDate(entry.date)}</span>
      <span className="log-leader">
        <span className="log-rank">#1</span>
        {leader && <Crest cells={leader.crest} color={leader.family_color} cell={4} className="px" />}
        <span className="log-name">{leader ? leader.id : "No models"}</span>
      </span>
      <span className={`log-outcome ${entry.outcome}`}>{OUTCOMES[entry.outcome]}</span>
      <span className="log-size">
        {entry.models} models{entry.revision > 1 && <span className="log-updated"> · updated</span>}
      </span>
      {current && <span className="log-here">You're here</span>}
    </Link>
  );
}

function Duel({ winner, loser, loserBefore }: { winner: ModelResult; loser: ModelResult; loserBefore: number | null }) {
  const categories = Object.keys(winner.scores);
  return (
    <div className="duel panel px">
      <div className="duel-head">
        <div className="duel-side">
          <Link to={modelPath(loser.id)} className="model-name">
            {loser.id}
          </Link>
          <span className="mono muted">
            Previous #1 · {fmt.score(loser.overall)} now
            {loserBefore !== null && ` (${fmt.score(loserBefore)} last release)`}
          </span>
        </div>
        <span className="duel-vs">vs</span>
        <div className="duel-side" style={{ textAlign: "right" }}>
          <Link to={modelPath(winner.id)} className="model-name gold">
            {winner.id}
          </Link>
          <span className="mono muted">
            New #1 · {fmt.score(winner.overall)}{" "}
            {winner.is_new ? "(new this release)" : winner.previous_rank ? `(was #${winner.previous_rank})` : ""}
          </span>
        </div>
      </div>
      <table className="visually-hidden">
        <caption>Category scores, previous #1 against new #1</caption>
        <tbody>
          {categories.map((c) => (
            <tr key={c}>
              <th scope="row">{c}</th>
              <td>{fmt.score(loser.scores[c])}</td>
              <td>{fmt.score(winner.scores[c])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {categories.map((c) => {
        const a = loser.scores[c] ?? null;
        const b = winner.scores[c] ?? null;
        const diff = a !== null && b !== null ? b - a : 0;
        const tie = Math.abs(diff) < config.tie_line;
        return (
          <div key={c} className="duel-row" aria-hidden="true">
            <span className={!tie && diff < 0 ? "gold" : undefined}>{fmt.score(a)}</span>
            <span style={{ display: "flex", justifyContent: "flex-end" }}>
              <Segments value={a} count={20} highlight={!tie && diff < 0} reverse size="md" />
            </span>
            <span className="duel-mid">
              <span className="name">{c}</span>
              <span className="diff">
                {tie ? "≈ tie" : diff > 0 ? `+${diff.toFixed(1)} ▶` : `◀ +${(-diff).toFixed(1)}`}
              </span>
            </span>
            <Segments value={b} count={20} highlight={!tie && diff > 0} size="md" />
            <span className={!tie && diff > 0 ? "gold" : undefined} style={{ textAlign: "right" }}>
              {fmt.score(b)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function TopFive({ models }: { models: ModelResult[] }) {
  return (
    <div className="duel panel px">
      <h2 className="panel-title">Top 5 this release</h2>
      {models.slice(0, 5).map((m) => (
        <div key={m.id} className="top-five-row">
          <span style={{ width: 24 }}>{m.rank}</span>
          <Crest cells={m.crest} color={m.family_color} cell={5} />
          <Link to={modelPath(m.id)} className="model-name" style={{ flex: "1 1 auto" }}>
            {m.id}
          </Link>
          {m.tied && <span className="tied">≈ tied</span>}
          <span>{fmt.score(m.overall)}</span>
        </div>
      ))}
    </div>
  );
}

function LeadMeter({ lead, second, changed }: { lead: number; second: string; changed: boolean }) {
  const tie = config.tie_line;
  const max = Math.max(4, Math.ceil(lead) + 1);
  const pct = (v: number) => `${(Math.min(v, max) / max) * 100}%`;
  const clear = lead > tie;
  return (
    <div className={`meter-card panel ${clear ? "px-gold" : "px"}`}>
      <h2 className="panel-title">{changed ? "Is it a real win?" : "How safe is #1?"}</h2>
      <p>
        LiveBench runs each test once, so scores wobble a little. We only call a new #1 when the lead is bigger than{" "}
        {tie} point.
      </p>
      <div className="stack" style={{ gap: 8 }}>
        <div className="meter" role="img" aria-label={`Lead of ${fmt.score(lead)} points; the tie zone is under ${tie} point`}>
          <div className="meter-tie" style={{ width: pct(tie) }} />
          <div className="meter-lead" style={{ width: pct(lead) }} />
        </div>
        <div className="meter-axis" aria-hidden="true">
          <span style={{ left: 0, transform: "none" }}>0</span>
          <span style={{ left: pct(tie) }}>{tie}</span>
          <span style={{ left: pct(lead), color: "var(--gold)" }}>{fmt.score(lead)}</span>
          <span style={{ right: 0, left: "auto", transform: "none" }}>{max} pts</span>
        </div>
        <span className="meter-note">Striped area = tie zone (under {tie} point)</span>
      </div>
      <div className="meter-result">
        <span className={`lead ${clear ? "gold" : ""}`}>+{fmt.score(lead)}</span>
        <p>
          points ahead of #2 {second}. {clear ? (changed ? "A clear win." : "A clear lead.") : "Inside the tie zone, so it's a shared lead."}
        </p>
      </div>
    </div>
  );
}

function News({ events, byId }: { events: ReleaseEvents; byId: Map<string, ModelResult> }) {
  const { newModels, biggestGain, biggestDrop, harder, categoryLeaders } = events;
  const rankOf = (id: string) => byId.get(id)?.rank;
  const cards = [];

  if (newModels.length) {
    const shown = newModels.slice(0, 4);
    cards.push(
      <TiltCard key="new" className="news-card panel px">
        <h3>
          {newModels.length} new {newModels.length === 1 ? "model" : "models"}
        </h3>
        <ul>
          {shown.map((m) => (
            <li key={m.model}>
              #{m.rank} <Link to={modelPath(m.model)}>{m.model}</Link>
            </li>
          ))}
          {newModels.length > shown.length && <li className="muted">+{newModels.length - shown.length} more</li>}
        </ul>
      </TiltCard>,
    );
  }
  if (biggestGain) {
    cards.push(
      <TiltCard key="gain" className="news-card panel px">
        <h3>Biggest gain</h3>
        <Link to={modelPath(biggestGain.model)} className="model-name">
          {biggestGain.model}
        </Link>
        <p>
          <span className="mono" style={{ color: "var(--up)" }}>
            {fmt.points(biggestGain.change)}
          </span>{" "}
          points{harder ? ", while most models dropped" : ""}. Now #{rankOf(biggestGain.model)}.
        </p>
      </TiltCard>,
    );
  }
  if (biggestDrop) {
    cards.push(
      <TiltCard key="drop" className="news-card panel px">
        <h3>Biggest drop</h3>
        <Link to={modelPath(biggestDrop.model)} className="model-name">
          {biggestDrop.model}
        </Link>
        <p>
          <span className="mono" style={{ color: "var(--down)" }}>
            {fmt.points(biggestDrop.change)}
          </span>{" "}
          points. Now #{rankOf(biggestDrop.model)}.
        </p>
      </TiltCard>,
    );
  }
  if (harder) {
    cards.push(
      <TiltCard key="harder" className="news-card panel px">
        <h3>A harder release</h3>
        <p>
          {harder.lower} of {harder.returning} returning models scored lower, by about{" "}
          {Math.abs(harder.medianChange).toFixed(1)} points (median). LiveBench swapped in harder questions, so compare{" "}
          <strong>ranks</strong> within a release, not scores across releases.
        </p>
      </TiltCard>,
    );
  }
  if (categoryLeaders.length) {
    cards.push(
      <TiltCard key="cats" className="news-card panel px">
        <h3>New category leaders</h3>
        <ul>
          {categoryLeaders.map((c) => (
            <li key={c.category}>
              {c.category}: <Link to={modelPath(c.model)}>{c.model}</Link>{" "}
              <span className="muted">(+{fmt.score(c.lead)} over #2)</span>
            </li>
          ))}
        </ul>
      </TiltCard>,
    );
  }

  if (!cards.length) return null;
  return (
    <section aria-label="What changed" className={`news news-${cards.length}`}>
      {cards}
    </section>
  );
}
