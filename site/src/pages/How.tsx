import { useEffect } from "react";
import { Link } from "react-router-dom";
import { config } from "../config";
import { TierTile } from "../ui/pixel";

export function HowPage() {
  useEffect(() => {
    document.title = "How scoring works · AI Arena";
  }, []);
  const weighted = Object.keys(config.category_text);

  return (
    <div className="wrap page">
      <article className="prose">
        <p className="eyebrow">How scoring works</p>
        <h1 className="hero-title" style={{ fontSize: 44 }}>
          Where the numbers come from
        </h1>
        <p>
          <a href="https://livebench.ai">LiveBench</a> gives every AI model the same tests in {weighted.length}{" "}
          categories and scores each one 0–100. Answers are checked against known correct answers (Research is the
          exception: it's graded against a rubric, and LiveBench doesn't say whether a person or an AI model does the
          grading). The
          questions are refreshed regularly, so models can't simply memorise them. Think of it as an exam board: we
          don't set the exam, we publish the results in a way that's easier to read.
        </p>

        <h2>The overall score is a weighted average</h2>
        <p>
          LiveBench counts some categories more than others: Long Agentic counts double, and Coding and Design count one
          and a half times. Its own notes say every category counts equally, but its published numbers use these
          weights, so we do too. Pick a different focus under <Link to="/">What matters to you?</Link> to re-rank
          everything with other weights.
        </p>

        <h2>Why we show ties</h2>
        <p>
          LiveBench runs each test <strong>once</strong>. Running it again would give slightly different scores, so a
          gap of a few hundredths of a point means nothing. We mark a model as <strong>≈ tied</strong> when it is less
          than {config.tie_line} point behind the model above, and we only announce a new #1 ("Dethroned!") when the
          new leader is more than {config.tie_line} point ahead.
        </p>

        <h2>Tiers</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Tier</th>
              <th scope="col">Name</th>
              <th scope="col">Overall score</th>
            </tr>
          </thead>
          <tbody>
            {config.tiers.map((t, i) => {
              const above = config.tiers[i - 1]?.min;
              const range =
                t.min === null ? `below ${above}` : above == null ? `${t.min} or more` : `${t.min} to under ${above}`;
              return (
                <tr key={t.letter}>
                  <td>
                    <TierTile letter={t.letter} size={28} />
                  </td>
                  <td>{t.name}</td>
                  <td className="mono">{range}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <h2>Model types and one-liners</h2>
        <p>
          Each model's type and one-line description are worked out by code from its scores, never invented. A{" "}
          <strong>specialist</strong> scores {config.model_types.specialist_min_overall} or more without being an
          all-rounder, and is named after the category where it places highest among all models (the places the gold
          marks). An <strong>all-rounder</strong> scores {config.model_types.all_rounder_min_overall} or more
          with no big weak spot. Below {config.model_types.specialist_min_overall} overall, a model is{" "}
          <strong>entry-level</strong>. Price and speed labels come from LiveBench's cost and time per task.
        </p>

        <h2>Comparing releases</h2>
        <p>
          When LiveBench publishes a new release, it often swaps in harder questions, so most scores can drop at once.
          That's why we lead with <strong>ranks</strong>: compare ranks within a release, and treat score changes
          across releases with care.
        </p>

        <h2>Keeping it up to date</h2>
        <p>
          A scheduled job checks LiveBench every 6 hours. A new release is checked before it's published here; if
          anything looks wrong, the site keeps showing the last good release. AI Arena isn't affiliated with LiveBench.
        </p>
      </article>
    </div>
  );
}
