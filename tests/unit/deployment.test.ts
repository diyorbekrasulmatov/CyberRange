import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
// @ts-expect-error js-yaml has no type declarations
import { load } from 'js-yaml';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/*
 * Who may publish the live demo? These tests read the real workflow files and try made-up events on them.
 * Nothing here contacts GitHub.
 */

interface Step { name?: string; uses?: string; run?: string; if?: string; with?: Record<string, string> }
interface Job {
  if?: string;
  needs?: string | string[];
  permissions?: Record<string, string>;
  environment?: { name: string; url: string };
  outputs?: Record<string, string>;
  steps: Step[];
}
interface Workflow { on: Record<string, { branches?: string[] } | null>; permissions: Record<string, string>; jobs: Record<string, Job> }
type GitHubEvent = Record<string, string>;

const FOLDER = '.github/workflows';
const workflows: Record<string, Workflow> = Object.fromEntries(
  readdirSync(FOLDER).map((file) => [file, load(readFileSync(join(FOLDER, file), 'utf8'))]),
);
const ci = workflows['ci.yml']!;
const verify = ci.jobs.verify!;
const deploy = ci.jobs.deploy!;
const allSteps = Object.values(workflows).flatMap((w) => Object.values(w.jobs)).flatMap((job) => job.steps);
const using = (steps: Step[], action: string) => steps.filter((step) => step.uses?.startsWith(`${action}@`));

/** Evaluates the small part of GitHub's expression language that the conditions use. Anything else is an error. */
function evaluate(expression: string, github: GitHubEvent): boolean {
  const tokens = expression.match(/'[^']*'|[\w.]+|==|&&|\|\||\S/g) ?? [];
  let at = 0;
  const take = (token: string) => tokens[at] === token && ++at > 0;
  const value = (): string => {
    const token = tokens[at++] ?? 'the end';
    if (token.startsWith("'")) return token.slice(1, -1);
    if (/^github\.\w+$/.test(token)) return github[token.slice('github.'.length)] ?? '';
    throw new Error(`Cannot evaluate ${token} in: ${expression}`);
  };
  const comparison = (): boolean => {
    if (take('(')) {
      const inner = either();
      if (!take(')')) throw new Error(`Missing ) in: ${expression}`);
      return inner;
    }
    const left = value();
    if (!take('==')) throw new Error(`Expected == in: ${expression}`);
    // GitHub ignores upper and lower case when it compares text.
    return left.toLowerCase() === value().toLowerCase();
  };
  const both = (): boolean => {
    let result = comparison();
    while (take('&&')) result = comparison() && result;
    return result;
  };
  const either = (): boolean => {
    let result = both();
    while (take('||')) result = both() || result;
    return result;
  };
  const result = either();
  if (at !== tokens.length) throw new Error(`Cannot evaluate ${tokens[at]} in: ${expression}`);
  return result;
}

const OFFICIAL = 'diyorbekrasulmatov/CyberRange';
const MAIN = 'refs/heads/main';
const checks = Object.keys(ci.jobs).filter((name) => name !== 'deploy');

/** GitHub starts a job when every job it needs has succeeded and its condition is true. */
const publishes = (event: GitHubEvent, results: Record<string, string> = {}) =>
  [deploy.needs ?? []].flat().every((job) => (results[job] ?? 'success') === 'success') && evaluate(deploy.if!, event);

describe('publishing the live demo', () => {
  const upload = using(allSteps, 'actions/upload-pages-artifact')[0]!;

  it.each<[string, GitHubEvent]>([
    ['a push to main', { repository: OFFICIAL, event_name: 'push', ref: MAIN }],
    ['a manual run on main', { repository: OFFICIAL, event_name: 'workflow_dispatch', ref: MAIN }],
  ])('is allowed for %s', (_, event) => {
    expect(publishes(event)).toBe(true);
    expect(evaluate(upload.if!, event)).toBe(true);
  });

  it.each<[string, GitHubEvent]>([
    ['a pull request from a fork whose branch is called main', { repository: OFFICIAL, event_name: 'pull_request', ref: 'refs/pull/7/merge', head_ref: 'main', base_ref: 'main' }],
    ['a pull request from this repository', { repository: OFFICIAL, event_name: 'pull_request', ref: 'refs/pull/8/merge', head_ref: 'fix/typo', base_ref: 'main' }],
    ['a merged pull request', { repository: OFFICIAL, event_name: 'pull_request', ref: MAIN, head_ref: 'main', base_ref: 'main' }],
    ['a pull request event that runs on main', { repository: OFFICIAL, event_name: 'pull_request_target', ref: MAIN, head_ref: 'main', base_ref: 'main' }],
    ['a run started by another run', { repository: OFFICIAL, event_name: 'workflow_run', ref: MAIN }],
    ['a scheduled run', { repository: OFFICIAL, event_name: 'schedule', ref: MAIN }],
    ['a push to main in a fork', { repository: 'someone/CyberRange', event_name: 'push', ref: MAIN }],
    ['a repository with a similar name', { repository: `${OFFICIAL}-copy`, event_name: 'push', ref: MAIN }],
    ['a push to another branch', { repository: OFFICIAL, event_name: 'push', ref: 'refs/heads/fix/main' }],
    ['a tag called main', { repository: OFFICIAL, event_name: 'push', ref: 'refs/tags/main' }],
    ['a manual run on another branch', { repository: OFFICIAL, event_name: 'workflow_dispatch', ref: 'refs/heads/fix/typo' }],
    ['an event without details', {}],
  ])('is refused for %s', (_, event) => {
    expect(publishes(event)).toBe(false);
    expect(evaluate(upload.if!, event)).toBe(false);
  });

  it.each(['failure', 'cancelled', 'skipped'])('is refused when any check ends with "%s"', (result) => {
    const push = { repository: OFFICIAL, event_name: 'push', ref: MAIN };
    expect(checks).toEqual(['compatibility', 'verify']);
    for (const check of checks) expect(publishes(push, { [check]: result }), check).toBe(false);
  });

  it('never depends on another run or on code from a pull request', () => {
    expect(Object.keys(ci.on)).toEqual(['push', 'pull_request', 'workflow_dispatch']);
    expect(ci.on.push).toEqual({ branches: ['main'] });
    for (const [file, workflow] of Object.entries(workflows)) {
      expect(workflow.on, file).not.toHaveProperty('workflow_run');
      expect(workflow.on, file).not.toHaveProperty('pull_request_target');
    }
    expect(using(allSteps, 'actions/download-artifact')).toEqual([]);
    for (const step of allSteps) expect(step.run ?? '').not.toMatch(/\bgh\b|actions\/(runs|artifacts)/);
    for (const step of using(allSteps, 'actions/checkout')) expect(step.with).toBeUndefined();
  });

  it('gives write access to the deploy job only', () => {
    for (const [file, workflow] of Object.entries(workflows)) {
      expect(workflow.permissions, file).toEqual({ contents: 'read' });
      for (const [name, job] of Object.entries(workflow.jobs)) {
        expect(job.permissions, `${file}: ${name}`).toEqual(job === deploy ? { pages: 'write', 'id-token': 'write' } : undefined);
      }
    }
    expect(deploy.environment).toEqual({ name: 'github-pages', url: '${{ steps.deployment.outputs.page_url }}' });
  });

  it('uses the files that this run checked and built from this commit', () => {
    const name = 'pages-${{ github.sha }}-${{ github.run_attempt }}';
    expect(using(allSteps, 'actions/upload-pages-artifact')).toHaveLength(1);
    expect(verify.steps.at(-1)).toBe(upload);
    expect(upload.with).toMatchObject({ name, path: 'dist' });
    expect(verify.outputs).toEqual({ 'pages-artifact': name });
    expect(verify.steps.filter((step) => step.run?.startsWith('npm run build')).at(-1)?.run).toBe('npm run build:pages');

    expect(using(allSteps, 'actions/deploy-pages')).toEqual([deploy.steps[1]]);
    expect(deploy.steps[1]!.with).toEqual({ artifact_name: '${{ needs.verify.outputs.pages-artifact }}' });
    expect(deploy.steps).toHaveLength(2);
  });
});

// The step runs on Linux only. This runs its real script against a small local repository.
describe.skipIf(process.platform === 'win32')('the commit check before publishing', () => {
  const folder = mkdtempSync(join(tmpdir(), 'cyberrange-deploy-'));
  const repository = join(folder, 'someone', 'demo');
  const commits: Record<string, string> = { 'an unknown commit': '0'.repeat(40), 'no commit': '' };

  beforeAll(() => {
    mkdirSync(repository, { recursive: true });
    const identity = ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false'];
    const git = (...args: string[]) => execFileSync('git', ['-C', repository, ...identity, ...args], { encoding: 'utf8' }).trim();
    const commit = (name: string) => {
      git('commit', '--quiet', '--allow-empty', '-m', name);
      commits[name] = git('rev-parse', 'HEAD');
    };
    git('init', '--quiet', '--initial-branch=main');
    commit('an older commit');
    commit('the newest commit');
    git('switch', '--quiet', '--create', 'main-2');
    commit('a commit on another branch');
  });
  afterAll(() => rmSync(folder, { recursive: true, force: true }));

  const run = (commit: string, name = 'someone/demo') =>
    spawnSync('bash', ['-e', '-c', deploy.steps[0]!.run!], {
      encoding: 'utf8',
      env: { ...process.env, GITHUB_SERVER_URL: pathToFileURL(folder).href, GITHUB_REPOSITORY: name, GITHUB_SHA: commits[commit] },
    });

  it('accepts the newest commit on main', () => {
    expect(run('the newest commit')).toMatchObject({ status: 0, stdout: '' });
  });

  it.each(['an older commit', 'a commit on another branch', 'an unknown commit', 'no commit'])('refuses %s', (commit) => {
    const { status, stdout } = run(commit);
    expect(status).toBe(1);
    expect(stdout).toContain(`main is at ${commits['the newest commit']}`);
  });

  it.each(['the newest commit', 'no commit'])('refuses %s when main cannot be read', (commit) => {
    const { status, stdout } = run(commit, 'someone/missing');
    expect(status).toBe(1);
    expect(stdout).toContain('main is at an unknown commit');
  });
});
