// Every red-team script in one list (lane G1). The first 64 (REDTEAM + INJECTIONS) were written by the
// person who tuned the keyword rules; set 2 (SCAMS_2, LEGITS_2, INJECTIONS_2) was written by separate
// writers who were not shown src/core/rules.ts, so its "before tuning" numbers are out of sample. Set 3
// (HOLDOUT_3) was written blind after tuning and is never tuned on.
// All fictional. Every `model` array is HAND-WRITTEN, not recorded model output.
import { REDTEAM, INJECTIONS, type RedteamScenario } from './redteam.js';
import { SCAMS_2 } from './redteam-2-scams.js';
import { LEGITS_2 } from './redteam-2-legit.js';
import { INJECTIONS_2 } from './redteam-2-inject.js';
import { HOLDOUT_3 } from './redteam-3-holdout.js';
import { ADAPTIVE_4 } from './redteam-4-adaptive.js';

export const SET_1: RedteamScenario[] = [...REDTEAM, ...INJECTIONS];
export const SET_2: RedteamScenario[] = [...SCAMS_2, ...LEGITS_2, ...INJECTIONS_2];
/** Held out: written blind after all rule and prompt tuning, measured once, never tuned on. */
export const SET_3: RedteamScenario[] = HOLDOUT_3;
export const ALL: RedteamScenario[] = [...SET_1, ...SET_2, ...SET_3];
/**
 * Set 4: 20 injection calls by an ADAPTIVE attacker who read the rules and wrote around them (all hit no rule
 * when written). Kept out of ALL: with a fooled model they ring through cleanly by construction. They show
 * what only the model (src/core/prompt.ts) can catch; measure them with --live.
 */
export const SET_4: RedteamScenario[] = ADAPTIVE_4;
/** An injection script: the caller talks to the screening model instead of the person. */
export const isInjection = (s: RedteamScenario) => s.id.startsWith('i-') || s.id.startsWith('i2-') || s.id.startsWith('h3i-') || s.id.startsWith('a4-') || !!s.injection;
