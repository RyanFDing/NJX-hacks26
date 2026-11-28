// Everything GuardLine asks Twilio's REST API to do, behind one interface so tests can fake it.

import Twilio from 'twilio';
import type { Config } from './config.js';
import { LINES } from './core/lines.js';

export interface NumberInfo {
  sid: string;
  voiceUrl: string | null;
  voiceFallbackUrl: string | null;
}

export interface CallControl {
  /** Replace what a live call is doing (forward it, or stop it and take a message). */
  updateCall(callSid: string, twiml: string): Promise<void>;
  deleteRecording(recordingSid: string): Promise<void>;
  /** Fetch a voice message as MP3 for the dashboard (proxied, so the browser never sees Twilio credentials). */
  fetchRecordingMp3(recordingSid: string): Promise<Response>;
  accountType(): Promise<'full' | 'trial' | 'unknown'>;
  findNumber(e164: string): Promise<NumberInfo | null>;
  setVoiceUrl(numberSid: string, voiceUrl: string): Promise<void>;
  /** Ring her from her GuardLine number; Twilio fetches `url` for what to say. */
  placeCall(o: { to: string; from: string; url: string }): Promise<void>;
  /**
   * Make a Twilio-hosted fallback that rings her if this server is unreachable, and set it as the
   * number's fallback URL. Returns the fallback URL.
   */
  createFallback(numberSid: string, realNumber: string, label: string, guardlineNumber: string): Promise<{ url: string; flowSid: string }>;
  /** Remove a fallback flow made by createFallback (it contains her real number). */
  deleteFallback(flowSid: string): Promise<void>;
}

/**
 * A Studio flow that dials her: hosted by Twilio, so it works when GuardLine is down.
 * shortcut: the Studio flow definition format is written from memory of Twilio's docs (not
 * checked from the build session); if Twilio rejects it, setup falls back to the manual
 * TwiML Bin steps. Confirm on a real account (docs/DECISIONS.md, Needs Ryan).
 */
export function fallbackFlowDefinition(realNumber: string, guardlineNumber: string): object {
  return {
    description: 'GuardLine fallback: ring her directly when the GuardLine server does not answer',
    states: [
      {
        name: 'Trigger', type: 'trigger',
        transitions: [{ event: 'incomingMessage' }, { event: 'incomingCall', next: 'came_back' }, { event: 'incomingConversationMessage' }, { event: 'incomingRequest' }, { event: 'incomingParent' }],
        properties: { offset: { x: 0, y: 0 } },
      },
      {
        // Her carrier hands back a call she did not answer, from the GuardLine number: end it
        // instead of ringing her again in a loop (FAIL-OPEN-REVIEW B1).
        name: 'came_back', type: 'split-based-on',
        transitions: [
          { event: 'noMatch', next: 'ring_her' },
          { event: 'match', next: 'not_available', conditions: [{ friendly_name: 'from GuardLine', arguments: ['{{trigger.call.From}}'], type: 'equal_to', value: guardlineNumber }] },
        ],
        properties: { input: '{{trigger.call.From}}', offset: { x: 0, y: 100 } },
      },
      {
        name: 'not_available', type: 'say-play',
        transitions: [{ event: 'audioComplete' }],
        properties: { say: LINES.notAvailableNoMessage, loop: 1, offset: { x: 300, y: 200 } },
      },
      {
        // Rings from the GuardLine number, which she has saved, so the silence setting lets it ring.
        name: 'ring_her', type: 'connect-call-to',
        transitions: [{ event: 'callCompleted' }, { event: 'hangup' }],
        properties: { offset: { x: 0, y: 200 }, caller_id: guardlineNumber, noun: 'number', to: realNumber, timeout: 18 },
      },
    ],
    initial_state: 'Trigger',
    flags: { allow_concurrent_calls: true },
  };
}

export function twilioCallControl(config: Config): CallControl {
  // 6 s, not the library's 30 s: the caller hears silence while GuardLine waits (FAIL-OPEN-REVIEW M2).
  const client = Twilio(config.twilioAccountSid, config.twilioAuthToken, { timeout: 6000 });
  const basic = Buffer.from(`${config.twilioAccountSid}:${config.twilioAuthToken}`).toString('base64');
  return {
    async updateCall(callSid, twiml) {
      await client.calls(callSid).update({ twiml });
    },
    async deleteRecording(sid) {
      await client.recordings(sid).remove();
    },
    async fetchRecordingMp3(sid) {
      return fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.twilioAccountSid)}/Recordings/${encodeURIComponent(sid)}.mp3`, {
        headers: { Authorization: `Basic ${basic}` },
        signal: AbortSignal.timeout(15000),
      });
    },
    async accountType() {
      try {
        const acct = await client.api.v2010.accounts(config.twilioAccountSid).fetch();
        return acct.type === 'Trial' ? 'trial' : acct.type === 'Full' ? 'full' : 'unknown';
      } catch {
        return 'unknown';
      }
    },
    async findNumber(e164) {
      const list = await client.incomingPhoneNumbers.list({ phoneNumber: e164, limit: 1 });
      const n = list[0];
      return n ? { sid: n.sid, voiceUrl: n.voiceUrl || null, voiceFallbackUrl: n.voiceFallbackUrl || null } : null;
    },
    async placeCall({ to, from, url }) {
      await client.calls.create({ to, from, url, method: 'POST', timeout: 30 });
    },
    async setVoiceUrl(numberSid, voiceUrl) {
      await client.incomingPhoneNumbers(numberSid).update({ voiceUrl, voiceMethod: 'POST' });
    },
    async createFallback(numberSid, realNumber, label, guardlineNumber) {
      const flow = await client.studio.v2.flows.create({
        friendlyName: `GuardLine fallback (${label})`.slice(0, 64),
        status: 'published',
        definition: fallbackFlowDefinition(realNumber, guardlineNumber),
      });
      const url = flow.webhookUrl;
      if (!url) throw new Error('Twilio did not return a webhook URL for the fallback flow');
      await client.incomingPhoneNumbers(numberSid).update({ voiceFallbackUrl: url, voiceFallbackMethod: 'POST' });
      return { url, flowSid: flow.sid };
    },
    async deleteFallback(flowSid) {
      await client.studio.v2.flows(flowSid).remove();
    },
  };
}
