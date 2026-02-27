import * as vscode from 'vscode';
import type { ResponseStreamer } from '../responseStreamer.js';
import type { CommandHandlerDeps } from '../commandRouter.js';
export declare function handleImplement(deps: CommandHandlerDeps, args: string, streamer: ResponseStreamer, _context: vscode.ChatContext, token: vscode.CancellationToken): Promise<void>;
