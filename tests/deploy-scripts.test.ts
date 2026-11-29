import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// The deploy scripts are run against FAKE fly / az / curl programs. The fakes log each call's
// arguments (one line per call) and answer from canned values set through FAKE_* variables.
// Nothing here touches the network.

const ROOT = resolve(__dirname, '..');
const FLY_SCRIPT = join(ROOT, 'scripts', 'deploy-fly.sh');
const AZURE_SCRIPT = join(ROOT, 'scripts', 'deploy-azure.sh');

const TWILIO_SID = 'AC' + 'a1b2c3d4'.repeat(4);
const TWILIO_TOKEN = 'tokenSECRETvalue0123456789abcdef';
const OPENAI_KEY = 'sk-testSECRETkey0123456789';

const FAKE_FLY = `#!/usr/bin/env bash
echo "$*" >> "$FAKE_LOG"
case "$1 $2" in
  "auth whoami") exit 0 ;;
  "apps list") echo '[]'; exit 0 ;;
  "secrets list") [ "\${FAKE_SECRETS_RC:-0}" = 0 ] || exit 1; echo "\${FAKE_SECRETS_JSON:-[]}"; exit 0 ;;
  "volumes list") [ "\${FAKE_VOLUMES_RC:-0}" = 0 ] || exit 1; echo '[]'; exit 0 ;;
esac
[ "$1" = "status" ] && exit "\${FAKE_STATUS_RC:-1}"
exit 0
`;

const FAKE_AZ = `#!/usr/bin/env bash
echo "$*" >> "$FAKE_LOG"
args="$*"
prev=""
for a in "$@"; do
  [ "$prev" = "--yaml" ] && cp "$a" "$FAKE_DIR/captured.yaml"
  prev="$a"
done
case "$1 $2" in
  "account show") exit 0 ;;
  "group exists") echo "\${FAKE_GROUP_EXISTS:-false}"; exit 0 ;;
  "acr show") echo "fake.azurecr.io"; exit 0 ;;
  "acr credential") echo "acrpassword-xyz"; exit 0 ;;
  "storage account") case "$3" in keys) echo "storagekey-xyz" ;; list) [ "\${FAKE_STORAGE_LIST_RC:-0}" = 0 ] || exit 1; echo "\${FAKE_STORAGE:-}" ;; esac; exit 0 ;;
  "acr list") echo "\${FAKE_ACR:-}"; exit 0 ;;
esac
case "$1 $2 $3" in
  "containerapp list "*) echo "\${FAKE_APPS:-}"; exit 0 ;;
  "containerapp revision list") echo "\${FAKE_OLD_REV:-}"; exit 0 ;;
  "containerapp update "*) exit "\${FAKE_UPDATE_RC:-0}" ;;
  "containerapp secret list") [ "\${FAKE_SECRET_LIST_RC:-0}" = 0 ] || exit 1; printf '%s\\n' \${FAKE_SECRET_NAMES:-}; exit 0 ;;
  "containerapp env show")
    case "$args" in
      *defaultDomain*) echo "fake-env.eastus.azurecontainerapps.io" ;;
      *"--query id"*) echo "/subscriptions/x/environments/fake" ;;
    esac
    exit 0 ;;
esac
exit 0
`;

const FAKE_CURL = `#!/usr/bin/env bash
case "$*" in
  *"/api/recipients"*) printf '%s' "\${FAKE_API_CODE:-401}"; exit 0 ;;
  *"/voice/incoming"*) printf '%s' "\${FAKE_VOICE_CODE:-403}"; exit 0 ;;
esac
[ "\${FAKE_HEALTH_RC:-0}" = 0 ] || exit 7
echo '{"ok":true}'
`;
const FAKE_SLEEP = `#!/usr/bin/env bash
exit 0
`;

let dir: string;
let logFile: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'deploy-test-'));
  logFile = join(dir, 'calls.log');
  writeFileSync(logFile, '');
  for (const [name, body] of [['flyctl', FAKE_FLY], ['az', FAKE_AZ], ['curl', FAKE_CURL], ['sleep', FAKE_SLEEP]] as const) {
    writeFileSync(join(dir, name), body);
    chmodSync(join(dir, name), 0o755);
  }
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function run(script: string, env: Record<string, string>) {
  const r = spawnSync('bash', [script], {
    input: '',
    encoding: 'utf8',
    timeout: 20000,
    env: {
      PATH: `${dir}:${process.env.PATH}`,
      HOME: dir,
      FAKE_LOG: logFile,
      FAKE_DIR: dir,
      AZ_BIN: join(dir, 'az'),
      APP_NAME: 'guardline-test',
      TWILIO_ACCOUNT_SID: TWILIO_SID,
      TWILIO_AUTH_TOKEN: TWILIO_TOKEN,
      OPENAI_API_KEY: OPENAI_KEY,
      ...env,
    },
  });
  const log = readFileSync(logFile, 'utf8');
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, log, calls: log.split('\n').filter(Boolean) };
}

function expectNoSecrets(r: { stdout: string; stderr: string }) {
  for (const s of [TWILIO_TOKEN, OPENAI_KEY]) {
    expect(r.stdout).not.toContain(s);
    expect(r.stderr).not.toContain(s);
  }
}

describe('scripts parse', () => {
  it('bash -n passes for both deploy scripts', () => {
    for (const s of [FLY_SCRIPT, AZURE_SCRIPT]) {
      const r = spawnSync('bash', ['-n', s], { encoding: 'utf8' });
      expect(r.status, r.stderr).toBe(0);
    }
  });
});

describe('deploy-fly.sh', () => {
  it('stops without changing anything when the existing app\'s secrets cannot be read', () => {
    const r = run(FLY_SCRIPT, { FAKE_STATUS_RC: '0', FAKE_SECRETS_RC: '1' });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('admin password was not touched');
    expect(r.log).not.toContain('secrets set');
    expect(r.calls.some((c) => c.startsWith('deploy'))).toBe(false);
  }, 20000);

  it('stops, and never makes a second empty volume, when the volume list cannot be read', () => {
    const r = run(FLY_SCRIPT, {
      FAKE_STATUS_RC: '0',
      FAKE_SECRETS_JSON: '[{"name":"ADMIN_SECRET"}]',
      FAKE_VOLUMES_RC: '1',
    });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('fly volumes list failed');
    expect(r.calls.some((c) => c.startsWith('volumes create'))).toBe(false);
    expect(r.calls.some((c) => c.startsWith('secrets set'))).toBe(false);
    expect(r.calls.some((c) => c.startsWith('deploy'))).toBe(false);
  }, 20000);

  it('checks the locks after a deploy, and warns when one is off', () => {
    const ok = run(FLY_SCRIPT, { FAKE_STATUS_RC: '0', FAKE_SECRETS_JSON: '[{"name":"ADMIN_SECRET"}]' });
    expect(ok.status, ok.stderr).toBe(0);
    expect(ok.stdout).toContain('Checked: the dashboard');
    writeFileSync(logFile, '');
    const open = run(FLY_SCRIPT, { FAKE_STATUS_RC: '0', FAKE_SECRETS_JSON: '[{"name":"ADMIN_SECRET"}]', FAKE_API_CODE: '200' });
    expect(open.stdout).toContain('Warning: one safety check after the deploy did not pass');
    expect(open.stdout).toContain('Run this same command again in a minute'); // an upgrade: her number is already connected
    expect(open.stdout).not.toContain('Do not connect her number yet');
  }, 20000);

  it('keeps an existing admin password and deploys one machine', () => {
    const r = run(FLY_SCRIPT, { FAKE_STATUS_RC: '0', FAKE_SECRETS_JSON: '[{"Name":"ADMIN_SECRET"}]' });
    expect(r.status, r.stderr).toBe(0);
    const set = r.calls.filter((c) => c.includes('secrets set'));
    expect(set.length).toBe(1);
    expect(set[0]).not.toContain('ADMIN_SECRET=');
    expect(r.stdout).toContain('unchanged');
    // An upgrade of a server she already relies on must not say she is unprotected (G4 psych review M3).
    expect(r.stdout).toContain('has been upgraded');
    expect(r.stdout).not.toContain('not protecting anyone yet');
    const deploy = r.calls.filter((c) => c.startsWith('deploy'));
    expect(deploy.length).toBe(1);
    expect(deploy[0]).toContain('--ha=false');
  }, 20000);

  it('new app: sets a fresh admin secret, shows it once, never prints the other secrets', () => {
    const r = run(FLY_SCRIPT, { FAKE_STATUS_RC: '1' });
    expect(r.status, r.stderr).toBe(0);
    const set = r.calls.find((c) => c.includes('secrets set')) ?? '';
    const m = set.match(/ADMIN_SECRET=(\S+)/);
    expect(m).not.toBeNull();
    expect(r.stdout).toContain(`Admin password:   ${m![1]}`);
    // Shown before the deploy too, so a failed build or slow start cannot lose it.
    expect(r.stdout.indexOf('Admin password:')).toBeLessThan(r.stdout.indexOf('Building and deploying'));
    expectNoSecrets(r);
  }, 20000);
});

describe('deploy-azure.sh', () => {
  const secretsChanged = (log: string) =>
    /secret set|containerapp update|containerapp create/.test(log);

  it('stops without changing anything when the existing app\'s secret list cannot be read', () => {
    const r = run(AZURE_SCRIPT, { FAKE_GROUP_EXISTS: 'true', FAKE_APPS: 'guardline-test', FAKE_SECRET_LIST_RC: '1' });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('admin password was not touched');
    expect(secretsChanged(r.log)).toBe(false);
    expect(r.log).not.toContain('acr build');
    expect(r.log).not.toContain('group create');
  }, 20000);

  it('existing app: a failed storage lookup stops the script instead of linking a new, empty data share', () => {
    const r = run(AZURE_SCRIPT, {
      FAKE_GROUP_EXISTS: 'true',
      FAKE_APPS: 'guardline-test',
      FAKE_ACR: 'glguardlinetestabc123',
      FAKE_STORAGE: 'glguardlinetabc123',
      FAKE_OLD_REV: 'guardline-test--rev1',
      FAKE_SECRET_NAMES: 'twilio-account-sid twilio-auth-token openai-api-key admin-secret registry-password',
      FAKE_STORAGE_LIST_RC: '1',
    });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('Could not read the data storage');
    for (const cmd of ['storage account create', 'storage share-rm', 'containerapp env storage set', 'containerapp update', 'containerapp secret set']) {
      expect(r.calls.some((c) => c.startsWith(cmd)), cmd).toBe(false);
    }
  }, 20000);

  it('existing app: an empty registry or storage answer stops the script; an upgrade never creates either', () => {
    const base = {
      FAKE_GROUP_EXISTS: 'true\r', // as az.exe prints it from WSL
      FAKE_APPS: 'guardline-test\r',
      FAKE_SECRET_NAMES: 'twilio-account-sid twilio-auth-token openai-api-key admin-secret registry-password',
    };
    const r = run(AZURE_SCRIPT, { ...base, FAKE_ACR: 'glguardlinetestabc123' }); // storage comes back empty
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('no place for its saved calls');
    for (const cmd of ['containerapp create', 'storage account create', 'containerapp env storage set', 'containerapp update']) {
      expect(r.calls.some((c) => c.startsWith(cmd)), cmd).toBe(false);
    }
    writeFileSync(logFile, '');
    const ok = run(AZURE_SCRIPT, { ...base, FAKE_ACR: 'glguardlinetestabc123', FAKE_STORAGE: 'glguardlinetabc123', FAKE_OLD_REV: 'guardline-test--rev1' });
    expect(ok.status, ok.stderr).toBe(0);
    expect(ok.calls.some((c) => c.startsWith('acr create') || c.startsWith('storage account create') || c.startsWith('containerapp create'))).toBe(false);
    // The old copy is stopped before the new one starts: never two copies on one SQLite file.
    const deact = ok.calls.findIndex((c) => c.startsWith('containerapp revision deactivate') && c.includes('guardline-test--rev1'));
    const upd = ok.calls.findIndex((c) => c.startsWith('containerapp update'));
    expect(deact).toBeGreaterThanOrEqual(0);
    expect(deact).toBeLessThan(upd);
  }, 20000);

  describe('Azure upgrade safety (review 2)', () => {
    const up = {
      FAKE_GROUP_EXISTS: 'true',
      FAKE_APPS: 'guardline-test',
      FAKE_SECRET_NAMES: 'twilio-account-sid twilio-auth-token openai-api-key admin-secret registry-password',
      FAKE_ACR: 'glguardlinetestabc123',
      FAKE_STORAGE: 'glguardlinetabc123',
      FAKE_OLD_REV: 'guardline-test--rev1',
    };
    it('every upgrade makes a new revision, even on the same commit', () => {
      const r = run(AZURE_SCRIPT, up);
      expect(r.status, r.stderr).toBe(0);
      expect(r.calls.find((c) => c.startsWith('containerapp update'))).toMatch(/--revision-suffix d\d+/);
    }, 20000);
    it('a failed update switches the old version back on and says so', () => {
      const r = run(AZURE_SCRIPT, { ...up, FAKE_UPDATE_RC: '1' });
      expect(r.status).not.toBe(0);
      const deact = r.calls.filter((c) => c.startsWith('containerapp revision deactivate'));
      expect(deact.some((c) => /--revision guardline-test--d\d+/.test(c))).toBe(true); // the new one is stopped
      expect(r.calls.some((c) => c.startsWith('containerapp revision activate') && c.includes('guardline-test--rev1'))).toBe(true);
      expect(r.stdout).toContain('The old version was switched back on.');
    }, 20000);
    it('a new version that never answers /health is replaced by the old one again', () => {
      const r = run(AZURE_SCRIPT, { ...up, FAKE_HEALTH_RC: '1' });
      expect(r.status).not.toBe(0);
      expect(r.calls.some((c) => c.startsWith('containerapp revision activate') && c.includes('guardline-test--rev1'))).toBe(true);
      expect(r.stderr).toContain('did not answer');
    }, 20000);
    it('an empty registry answer on an upgrade stops before anything is created', () => {
      const r = run(AZURE_SCRIPT, { ...up, FAKE_ACR: '' });
      expect(r.status).not.toBe(0);
      expect(r.stderr).toContain('no place for its program files');
      expect(r.calls.some((c) => c.startsWith('acr create') || c.startsWith('containerapp update') || c.startsWith('containerapp revision deactivate'))).toBe(false);
    }, 20000);
  });

  it('existing app: never sets admin-secret, switches the image', () => {
    const r = run(AZURE_SCRIPT, {
      FAKE_GROUP_EXISTS: 'true',
      FAKE_APPS: 'guardline-test',
      FAKE_ACR: 'glguardlinetestabc123',
      FAKE_STORAGE: 'glguardlinetabc123',
      FAKE_OLD_REV: 'guardline-test--rev1',
      FAKE_SECRET_NAMES: 'twilio-account-sid twilio-auth-token openai-api-key admin-secret registry-password',
    });
    expect(r.status, r.stderr).toBe(0);
    const set = r.calls.filter((c) => c.includes('containerapp secret set'));
    expect(set.length).toBe(1);
    expect(set[0]).not.toContain('admin-secret=');
    const upd = r.calls.filter((c) => c.startsWith('containerapp update'));
    expect(upd.length).toBe(1);
    expect(upd[0]).toContain('--image fake.azurecr.io/guardline:');
    expect(r.calls.some((c) => c.startsWith('containerapp create'))).toBe(false);
    expect(r.stdout).toContain('unchanged');
    // An upgrade of a server she already relies on must not say she is unprotected (G4 psych review M3).
    expect(r.stdout).toContain('has been upgraded');
    expect(r.stdout).not.toContain('not protecting anyone yet');
    expectNoSecrets(r);
  }, 20000);

  it('existing app: every setting goes in one --set-env-vars (a repeated flag keeps only the last)', () => {
    const r = run(AZURE_SCRIPT, {
      FAKE_GROUP_EXISTS: 'true',
      FAKE_APPS: 'guardline-test',
      FAKE_ACR: 'glguardlinetestabc123',
      FAKE_STORAGE: 'glguardlinetabc123',
      FAKE_OLD_REV: 'guardline-test--rev1',
      FAKE_SECRET_NAMES: 'twilio-account-sid twilio-auth-token openai-api-key admin-secret registry-password',
      OPENAI_BASE_URL: 'https://example-resource.openai.azure.com/openai/v1',
      SCREENER_MODEL: 'screener-deployment',
    });
    expect(r.status, r.stderr).toBe(0);
    const upd = r.calls.find((c) => c.startsWith('containerapp update'))!;
    expect(upd.split('--set-env-vars').length - 1).toBe(1);
    expect(upd).toMatch(/--set-env-vars PUBLIC_BASE_URL=https:\/\/guardline-test\.\S+ OPENAI_BASE_URL=https:\/\/example-resource\S+ SCREENER_MODEL=screener-deployment/);
  }, 20000);

  it('new app: creates from a YAML with one replica and the /data volume, never prints secrets', () => {
    const r = run(AZURE_SCRIPT, { FAKE_GROUP_EXISTS: 'false' });
    expect(r.status, r.stderr).toBe(0);
    const create = r.calls.filter((c) => c.startsWith('containerapp create'));
    expect(create.length).toBe(1);
    expect(create[0]).toContain('--yaml');
    const yamlPath = join(dir, 'captured.yaml');
    expect(existsSync(yamlPath)).toBe(true);
    const yaml = readFileSync(yamlPath, 'utf8');
    expect(yaml).toMatch(/minReplicas: 1\b/);
    expect(yaml).toMatch(/maxReplicas: 1\b/);
    expect(yaml).toContain('mountPath: /data');
    expect(yaml).toContain('storageType: AzureFile');
    expect(yaml).toContain('nobrl');
    expect(yaml).toContain('targetPort: 8080');
    expect(yaml).toContain('name: admin-secret');
    expect(r.stdout).toMatch(/Admin password:   [0-9a-f]{24}/);
    expect(r.stdout).toContain('/voice/incoming');
    expectNoSecrets(r);
    for (const s of ['acrpassword-xyz', 'storagekey-xyz']) {
      expect(r.stdout).not.toContain(s);
      expect(r.stderr).not.toContain(s);
    }
  }, 20000);
});
