import * as vscode from 'vscode';

export class ResponseStreamer {
  constructor(private readonly stream: vscode.ChatResponseStream) {}

  heading(text: string): void {
    this.stream.markdown(`## ${text}\n\n`);
  }

  markdown(text: string): void {
    this.stream.markdown(text);
  }

  error(message: string): void {
    this.stream.markdown(`\n**Error:** ${message}\n`);
  }

  progress(message: string): void {
    this.stream.progress(message);
  }

  phase(phase: string, feature: string): void {
    this.stream.markdown(`> Phase: **${phase}** | Feature: **${feature}**\n\n`);
  }

  code(language: string, code: string): void {
    this.stream.markdown(`\n\`\`\`${language}\n${code}\n\`\`\`\n`);
  }

  button(title: string, command: string, args?: unknown[]): void {
    this.stream.button({
      command,
      title,
      arguments: args,
    });
  }

  artifact(type: string, summary: string): void {
    this.stream.markdown(`\n**Artifact:** \`${type}\` — ${summary}\n`);
  }

  table(headers: string[], rows: string[][]): void {
    this.stream.markdown(`\n| ${headers.join(' | ')} |\n`);
    this.stream.markdown(`| ${headers.map(() => '---').join(' | ')} |\n`);
    for (const row of rows) {
      this.stream.markdown(`| ${row.join(' | ')} |\n`);
    }
    this.stream.markdown('\n');
  }
}
