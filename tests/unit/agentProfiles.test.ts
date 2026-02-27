import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseAgentMarkdown, AgentProfileLoader } from '../../extension/src/orchestrator/agentProfiles.js';
import { HandoffManager } from '../../extension/src/orchestrator/handoffManager.js';

const workspaces: string[] = [];

function makeWorkspace(): string {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'cnogo-agent-profiles-'));
  workspaces.push(workspace);
  return workspace;
}

afterEach(() => {
  while (workspaces.length > 0) {
    const workspace = workspaces.pop();
    if (workspace) {
      fs.rmSync(workspace, { recursive: true, force: true });
    }
  }
});

describe('agentProfiles', () => {
  it('parses frontmatter fields and markdown body', () => {
    const source = [
      '---',
      'name: meridian-implementer',
      'model: sonnet',
      'tools:',
      '  - memory_claim',
      '  - cnogo_terminal',
      'maxTurns: 30',
      '---',
      '',
      '# Implementer',
      'Do work.',
      '',
    ].join('\n');

    const parsed = parseAgentMarkdown(source);
    expect(parsed.frontmatter.name).toBe('meridian-implementer');
    expect(parsed.frontmatter.model).toBe('sonnet');
    expect(parsed.frontmatter.maxTurns).toBe('30');
    expect(parsed.frontmatter.tools).toEqual(['memory_claim', 'cnogo_terminal']);
    expect(parsed.body).toContain('# Implementer');
  });

  it('loads profile from .github agents directory', async () => {
    const workspace = makeWorkspace();
    const agentDir = path.join(workspace, '.github', 'agents');
    fs.mkdirSync(agentDir, { recursive: true });
    const filePath = path.join(agentDir, 'meridian-implementer.agent.md');
    fs.writeFileSync(
      filePath,
      [
        '---',
        'name: meridian-implementer',
        'description: custom impl',
        'model: sonnet',
        'tools:',
        '  - memory_claim',
        '  - memory_report_done',
        'maxTurns: 21',
        'handoffs:',
        '  - meridian-orchestrator',
        '---',
        '',
        '# Custom Prompt',
        'Always verify.',
      ].join('\n'),
      'utf-8',
    );

    const loader = new AgentProfileLoader(workspace, new HandoffManager());
    const profile = await loader.load('meridian-implementer');

    expect(profile.sourcePath).toBe(filePath);
    expect(profile.description).toBe('custom impl');
    expect(profile.model).toBe('sonnet');
    expect(profile.maxTurns).toBe(21);
    expect(profile.tools).toEqual(['memory_claim', 'memory_report_done']);
    expect(profile.prompt).toContain('Custom Prompt');
  });

  it('falls back to handoff manager definition when markdown file is missing', async () => {
    const workspace = makeWorkspace();
    const loader = new AgentProfileLoader(workspace, new HandoffManager());

    const profile = await loader.load('meridian-debugger');

    expect(profile.sourcePath).toBe('[fallback:handoff-manager]');
    expect(profile.tools.length).toBeGreaterThan(0);
    expect(profile.maxTurns).toBeGreaterThan(0);
  });
});
