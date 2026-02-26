import * as vscode from 'vscode';
export declare class ResponseStreamer {
    private readonly stream;
    constructor(stream: vscode.ChatResponseStream);
    heading(text: string): void;
    markdown(text: string): void;
    error(message: string): void;
    progress(message: string): void;
    phase(phase: string, feature: string): void;
    code(language: string, code: string): void;
    button(title: string, command: string, args?: unknown[]): void;
    artifact(type: string, summary: string): void;
    table(headers: string[], rows: string[][]): void;
}
