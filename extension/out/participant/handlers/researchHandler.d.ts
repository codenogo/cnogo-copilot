import * as vscode from 'vscode';
import type { ResponseStreamer } from '../responseStreamer.js';
import type { CommandHandlerDeps } from '../commandRouter.js';
export declare function handleResearch(_deps: CommandHandlerDeps, args: string, streamer: ResponseStreamer, _context: vscode.ChatContext, _token: vscode.CancellationToken): Promise<void>;
