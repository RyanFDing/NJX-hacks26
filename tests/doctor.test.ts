import { describe, it, expect } from 'vitest';
import { runDoctor } from '../src/doctor.js';
import { makeDeps, makeConfig, addMargaret } from './helpers.js';

const modelsOk = (ids: string[]) => (async (url: string) => url.endsWith('/models')
  ? new Response(JSON.stringify({ data: ids.map(id => ({ id })) }), { status: 200 })
  : new Response('ok', { status: 200 })) as unknown as typeof fetch;

describe('doctor', () => {
  it('passes a healthy install', async () => {
    const deps = makeDeps();
    addMargaret(deps.db);
    deps.control.findNumber.mockResolvedValue({ sid: 'PN1', voiceUrl: 'https://guardline.test/voice/incoming', voiceFallbackUrl: 'https://webhooks.twilio.com/x' });
    const c = deps.config;
    const checks = await runDoctor({ ...deps, fetchImpl: modelsOk([c.screenerModel, c.realtimeModel, c.transcribeModel]), env: {} });
    expect(checks.filter(x => x.level !== 'ok')).toEqual([]);
  });

  it('explains a trial account, a disconnected number, a bad key and a database off the volume', async () => {
    const deps = makeDeps(undefined, makeConfig({ DB_PATH: 'guardline.db' }));
    addMargaret(deps.db);
    deps.control.accountType.mockResolvedValue('trial');
    deps.control.findNumber.mockResolvedValue({ sid: 'PN1', voiceUrl: 'https://old.example/voice', voiceFallbackUrl: null });
    const checks = await runDoctor({ ...deps, fetchImpl: (async () => new Response('', { status: 401 })) as any, env: { FLY_APP_NAME: 'guardline-test' } });
    const byName = (n: string) => checks.filter(x => x.name.startsWith(n));
    expect(byName('Twilio account')[0].level).toBe('fail');
    expect(byName('GuardLine number')[0].fix).toMatch(/Connect this number/);
    expect(byName('OpenAI account')[0].detail).toMatch(/did not accept the key/);
    expect(byName('Saved history')[0].fix).toMatch(/fly secrets set DB_PATH=\/data\/guardline.db --app guardline-test/);
    expect(byName("GuardLine's web address")[0].level).toBe('warn');
    // No variable names on the family's screen except inside a command to run.
    for (const c of checks) expect(c.detail).not.toMatch(/PUBLIC_BASE_URL|TRUST_PROXY|DB_PATH|SCREENER_MODEL/);
  });

  it('names models the key cannot use', async () => {
    const deps = makeDeps();
    const checks = await runDoctor({ ...deps, fetchImpl: modelsOk(['some-other-model']), env: {} });
    expect(checks.find(x => x.name === 'OpenAI account')!.detail).toMatch(/cannot use/);
  });

  it('names another provider, not platform.openai.com, when OPENAI_BASE_URL points elsewhere (Azure test deploy)', async () => {
    const deps = makeDeps(undefined, makeConfig({ OPENAI_BASE_URL: 'https://example-resource.openai.azure.com/openai/v1' }));
    const c = deps.config;
    const checks = await runDoctor({ ...deps, fetchImpl: modelsOk([c.screenerModel, c.realtimeModel, c.transcribeModel]), env: {} });
    const p = checks.find(x => x.name === 'Model provider')!;
    expect(p.level).toBe('ok');
    expect(`${p.detail} ${p.fix ?? ''}`).not.toMatch(/platform\.openai\.com/);
    expect(p.detail).toMatch(/example-resource\.openai\.azure\.com/);
  });
});
