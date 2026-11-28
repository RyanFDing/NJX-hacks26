import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screenCall } from '../src/screener.js';

vi.mock('openai', () => {
  const create = vi.fn();
  return { default: class { chat = { completions: { create } }; constructor(public opts: any) {} }, __create: create };
});

async function mockCreate() {
  return ((await import('openai')) as any).__create as ReturnType<typeof vi.fn>;
}

const input = { transcript: [{ role: 'caller' as const, text: 'Hi', timestamp: 't' }], callerNumber: '+15559990000', recipientName: 'Margaret', iteration: 1, facts: [], ruleHits: [] };

describe('screenCall', () => {
  let create: ReturnType<typeof vi.fn>;
  beforeEach(async () => { create = await mockCreate(); create.mockReset(); });

  it('returns the parsed decision and uses the configured model', async () => {
    create.mockResolvedValue({ choices: [{ message: { content: '{"action":"approve","confidence":0.9,"reasoning":"ok","red_flags":[]}' } }] });
    const d = await screenCall(input, { apiKey: 'k', model: 'some-model' });
    expect(d).toMatchObject({ action: 'approve', confidence: 0.9, iteration: 1 });
    expect(create.mock.calls[0][0].model).toBe('some-model');
    expect(create.mock.calls[0][0]).not.toHaveProperty('temperature');
    expect(create.mock.calls[0][1].timeout).toBeGreaterThan(0);
  });
  it('sends the prompt with the person name and the keyword hints', async () => {
    create.mockResolvedValue({ choices: [{ message: { content: '{"action":"approve","confidence":0.9}' } }] });
    await screenCall({ ...input, ruleHits: [{ id: 'gift_cards', label: 'asked for gift cards', severity: 'high' }] }, { apiKey: 'k', model: 'gpt-4o-mini' });
    const [{ messages, temperature }] = create.mock.calls[0];
    expect(messages[0].content).toContain('Margaret');
    expect(messages[1].content).toContain('asked for gift cards');
    expect(temperature).toBe(0.2);
  });
  it('throws (so the call fails open) on an API error, empty or malformed answer', async () => {
    create.mockRejectedValueOnce(new Error('500'));
    await expect(screenCall(input, { apiKey: 'k' })).rejects.toThrow();
    create.mockResolvedValueOnce({ choices: [{ message: { content: '' } }] });
    await expect(screenCall(input, { apiKey: 'k' })).rejects.toThrow();
    create.mockResolvedValueOnce({ choices: [{ message: { content: 'not json' } }] });
    await expect(screenCall(input, { apiKey: 'k' })).rejects.toThrow();
  });
});
