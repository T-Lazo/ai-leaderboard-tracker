import * as effects from "../vendor/pixelfx/effects.js";
import { FxStage } from "./fx";
import { Crest, Crown } from "./pixel";
import { Platform } from "./platform";

// The stage is 128 by 112 effect pixels (CSS scales them by --s), with the ground 12 up from the bottom: the
// champion stands in the middle, in front of a 128-pixel sun centred behind its head (see .reign in styles.css).
const SUN = 128;
// the champion's stone platform; the blossoms come to rest only along it (see .headline-petals, .recap-petals)
const PLATFORM = 112;

/**
 * The #1 keeps its place: its crest wears the crown in front of a slowly turning sun. With motion off, the sun
 * is one still frame.
 */
export function Reign({ crest, color, className }: { crest: boolean[]; color: string; className?: string }) {
  return (
    <span className={`reign ${className ?? ""}`}>
      <FxStage className="reign-sun" size={[SUN, SUN]} loop still={1} cues={[{ fx: effects.sunburst, x: SUN / 2, y: SUN / 2 }]} />
      <Platform width={PLATFORM} ground={12} />
      <span className="reign-crest">
        <Crest cells={crest} color={color} cell="calc(var(--s) * 4px)" className="px-gold" />
      </span>
      <span className="reign-crown">
        <Crown cell="calc(var(--s) * 2px)" />
      </span>
    </span>
  );
}

/** Cherry blossoms drifting down through whatever contains it and settling on its bottom edge. */
export function Petals({ className }: { className?: string }) {
  return (
    <span className={`petals ${className ?? ""}`}>
      <FxStage size={[320, 180]} loop still={6} cues={[{ fx: effects.cherryBlossoms, x: 160, y: 176 }]} />
    </span>
  );
}
