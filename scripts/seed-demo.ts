// Seeds a local database with one fictional protected person and sample calls made by running
// the demo scenarios through the real decision rules. For local screenshots only.
// Usage: DB_PATH=demo.db npx tsx scripts/seed-demo.ts
import Database from 'better-sqlite3';
import { initDb, createRecipient, logCall, addContact, newId, listRecipients } from '../src/db.js';
import { DEMO_SCENARIOS, simulateCall, scriptedJudge } from '../src/core/index.js';

const db = new Database(process.env.DB_PATH || 'guardline.db');
initDb(db);
const r = listRecipients(db).find(x => x.guardline_number === '+15550002222')
  ?? createRecipient(db, { name: 'Margaret', label: 'Mom', family_name: 'Dana', real_number: '+15550001111', guardline_number: '+15550002222' });

let hoursAgo = 1;
for (const s of DEMO_SCENARIOS) {
  const result = await simulateCall(s, scriptedJudge(s));
  const f = result.final;
  logCall(db, {
    id: `CAsample${s.id.replace(/\W/g, '')}`, recipient_id: r.id, caller_number: s.callerNumber,
    caller_name: null, stated_relationship: null, stated_purpose: result.transcript[5]?.text ?? null, // caller_name null: the reply is a sentence ("It's me, your grandson."); a real call's screener extracts the name
    knew_recipient_name: result.knewName, confidence_score: f.decision.confidence, risk_reasoning: `Sample: ${f.decision.reasoning}`,
    red_flags: f.decision.red_flags, outcome: f.outcome!, decision_source: f.source, questions_asked: result.questionsAsked,
    screening_ms: result.estimatedSeconds * 1000, caller_spoke: true, transcript: JSON.stringify(result.transcript),
    created_at: new Date(Date.now() - (hoursAgo += 5) * 3600e3).toISOString(),
  });
}
addContact(db, r.id, { id: newId(), phone_number: '+15550004444', name: 'Oak Street Pharmacy (sample)', relationship: 'pharmacy', kind: 'trusted' });
console.log(`Seeded ${DEMO_SCENARIOS.length} sample calls for the fictional person "${r.name}".`);
