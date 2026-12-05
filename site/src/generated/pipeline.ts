/* Generated from pipeline.schema.json by npm run types. Do not edit. */

export interface PipelineSchema {
  [k: string]: unknown;
}
/**
 * A label for values `at_most` (inclusive) or `below` (exclusive) a limit; no limit matches anything.
 *
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "Band".
 */
export interface Band {
  label: string;
  at_most?: number | null;
  below?: number | null;
}
/**
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "BreakdownCategory".
 */
export interface BreakdownCategory {
  parts: BreakdownPart[];
  scores: {
    [k: string]: {
      [k: string]: number;
    };
  };
}
/**
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "BreakdownPart".
 */
export interface BreakdownPart {
  name: string;
  gloss?: string;
  tasks: number;
}
/**
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "Category".
 */
export interface Category {
  name: string;
  columns: string[];
  weight: number;
}
/**
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "CategoryText".
 */
export interface CategoryText {
  specialist: string;
  phrase: string;
  description: string;
  icon: string;
}
/**
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "Config".
 */
export interface Config {
  tie_line: number;
  tiers: Tier[];
  price_labels: Band[];
  speed_labels: Band[];
  model_types: ModelTypes;
  category_text: {
    [k: string]: CategoryText;
  };
  events: Events;
  families: Family[];
  fallback_family_colors: string[];
  presets: Preset[];
  explain: Explain;
}
/**
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "Tier".
 */
export interface Tier {
  letter: string;
  name: string;
  min: number | null;
}
/**
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "ModelTypes".
 */
export interface ModelTypes {
  all_rounder_min_overall: number;
  all_rounder_max_spread: number;
  specialist_min_overall: number;
}
/**
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "Events".
 */
export interface Events {
  new_leader_margin: number;
  category_leader_margin: number;
  big_move_min: number;
  harder_release_median: number;
}
/**
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "Family".
 */
export interface Family {
  prefix: string;
  name: string;
  color: string;
}
/**
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "Preset".
 */
export interface Preset {
  id: string;
  label: string;
  weights:
    | "livebench"
    | {
        [k: string]: number;
      };
  max_cost_per_task?: number | null;
}
/**
 * The plain-English step: which model writes the text, and the checks every text must pass.
 *
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "Explain".
 */
export interface Explain {
  provider: string;
  base_url: string;
  model: string;
  api_key_env: string;
  timeout_seconds: number;
  max_output_tokens: number;
  max_calls_per_run: number;
  max_failed_attempts: number;
  min_words: number;
  max_words: number;
  banned_words: string[];
  known_names: string[];
}
/**
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "DerivedRelease".
 */
export interface DerivedRelease {
  date: string;
  revision: number;
  view: ReleaseView;
  events: Event[];
  warnings: string[];
  notes: string[];
  breakdown: {
    [k: string]: BreakdownCategory;
  } | null;
  explanations?: {
    [k: string]: Explanation;
  };
}
/**
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "ReleaseView".
 */
export interface ReleaseView {
  date: string;
  categories: Category[];
  models: ModelResult[];
}
/**
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "ModelResult".
 */
export interface ModelResult {
  id: string;
  family: string;
  family_color: string;
  crest: boolean[];
  scores: {
    [k: string]: number | null;
  };
  overall: number;
  rank: number;
  tier: string;
  tier_name: string;
  tied: boolean;
  cost_per_task: number | null;
  minutes_per_task: number | null;
  price_label: string | null;
  speed_label: string | null;
  model_type: string;
  best_category: string;
  weakest_category: string;
  one_liner: string;
  field_ranks: {
    [k: string]: number;
  };
  joint_field_ranks: string[];
  previous_rank: number | null;
  rank_change: number | null;
  is_new: boolean;
}
/**
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "Event".
 */
export interface Event {
  kind: string;
  data: {
    [k: string]: unknown;
  };
}
/**
 * A model's plain-English profile text. `source` says whether an LLM wrote it or the template did.
 *
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "Explanation".
 */
export interface Explanation {
  text: string;
  source: "llm" | "template";
  writer: string | null;
  prompt_version: number;
}
/**
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "ExplainRecord".
 */
export interface ExplainRecord {
  provider: string;
  writer: string;
  prompt_version: number;
  sources: {
    [k: string]: "cache" | "llm" | "template";
  };
  calls: number;
  retried?: {
    [k: string]: string;
  };
  warnings: string[];
}
/**
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "FileRecord".
 */
export interface FileRecord {
  url: string;
  present: boolean;
  etag?: string | null;
  last_modified?: string | null;
  sha256?: string | null;
  bytes?: number | null;
}
/**
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "IndexLeader".
 */
export interface IndexLeader {
  id: string;
  family_color: string;
  crest: boolean[];
}
/**
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "Manifest".
 */
export interface Manifest {
  date: string;
  revision: number;
  fetched_at: string;
  upstream: {
    [k: string]: FileRecord;
  };
  rules_version: number;
  config_sha256: string;
  pipeline_commit: string;
  warnings: string[];
  explain?: ExplainRecord | null;
  build?: {
    [k: string]: string;
  } | null;
}
/**
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "ReleaseEntry".
 */
export interface ReleaseEntry {
  date: string;
  revision: number;
  models: number;
  outcome: "first" | "held" | "new_leader" | "shared_lead";
  leader: IndexLeader | null;
}
/**
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "ReleaseIndex".
 */
export interface ReleaseIndex {
  latest: string | null;
  releases: ReleaseEntry[];
}
/**
 * This interface was referenced by `PipelineSchema`'s JSON-Schema
 * via the `definition` "Standing".
 */
export interface Standing {
  id: string;
  overall: number;
  rank: number;
  tier: string;
  tied: boolean;
}
