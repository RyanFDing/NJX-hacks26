// Every red-team script in one list (lane G1). The first 64 (REDTEAM + INJECTIONS) were written by the
// person who tuned the keyword rules; set 2 (SCAMS_2, LEGITS_2, INJECTIONS_2) was written by separate
// writers who were not shown src/core/rules.ts, so its "before tuning" numbers are out of sample.
// All fictional. Every `model` array is HAND-WRITTEN, not recorded model output.
import { REDTEAM, INJECTIONS, type RedteamScenario } from './redteam.js';
import { SCAMS_2 } from './redteam-2-scams.js';
import { LEGITS_2 } from './redteam-2-legit.js';
import { INJECTIONS_2 } from './redteam-2-inject.js';

export const SET_1: RedteamScenario[] = [...REDTEAM, ...INJECTIONS];
export const SET_2: RedteamScenario[] = [...SCAMS_2, ...LEGITS_2, ...INJECTIONS_2];
export const ALL: RedteamScenario[] = [...SET_1, ...SET_2];
/** An injection script: the caller talks to the screening model instead of the person. */
export const isInjection = (s: RedteamScenario) => s.id.startsWith('i-') || s.id.startsWith('i2-') || !!s.injection;
