import type { Event } from "../generated/pipeline";

export interface LeaderChange {
  kind: "new_leader" | "shared_lead";
  model: string;
  previousLeader: string;
  score: number;
  leadOverSecond: number;
  second: string;
}

export interface Move {
  model: string;
  change: number;
}

export interface ReleaseEvents {
  leader: LeaderChange | null;
  newModels: { model: string; rank: number }[];
  biggestGain: Move | null;
  biggestDrop: Move | null;
  harder: { returning: number; lower: number; medianChange: number } | null;
  categoryLeaders: { category: string; model: string; previousLeader: string; lead: number }[];
}

type Data = Record<string, unknown>;

function str(data: Data, key: string): string {
  const value = data[key];
  if (typeof value !== "string") throw new Error(`event field ${key} should be text`);
  return value;
}

function num(data: Data, key: string): number {
  const value = data[key];
  if (typeof value !== "number") throw new Error(`event field ${key} should be a number`);
  return value;
}

/** Turns the pipeline's loosely typed events into checked, named fields; a malformed event fails loudly. */
export function readEvents(events: Event[]): ReleaseEvents {
  const result: ReleaseEvents = {
    leader: null,
    newModels: [],
    biggestGain: null,
    biggestDrop: null,
    harder: null,
    categoryLeaders: [],
  };
  for (const { kind, data } of events) {
    switch (kind) {
      case "new_leader":
      case "shared_lead":
        result.leader = {
          kind,
          model: str(data, "model"),
          previousLeader: str(data, "previous_leader"),
          score: num(data, "score"),
          leadOverSecond: num(data, "lead_over_second"),
          second: str(data, "second"),
        };
        break;
      case "new_models": {
        const models = data.models;
        if (!Array.isArray(models)) throw new Error("event field models should be a list");
        result.newModels = models.map((m: Data) => ({ model: str(m, "model"), rank: num(m, "rank") }));
        break;
      }
      case "biggest_gain":
        result.biggestGain = { model: str(data, "model"), change: num(data, "change") };
        break;
      case "biggest_drop":
        result.biggestDrop = { model: str(data, "model"), change: num(data, "change") };
        break;
      case "harder_release":
        result.harder = { returning: num(data, "returning"), lower: num(data, "lower"), medianChange: num(data, "median_change") };
        break;
      case "category_leader":
        result.categoryLeaders.push({
          category: str(data, "category"),
          model: str(data, "model"),
          previousLeader: str(data, "previous_leader"),
          lead: num(data, "lead"),
        });
        break;
      default:
        break; // a newer pipeline may add kinds this build doesn't show yet
    }
  }
  return result;
}
