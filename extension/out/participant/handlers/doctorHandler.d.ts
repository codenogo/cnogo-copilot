import * as vscode from 'vscode';
import type { ResponseStreamer } from '../responseStreamer.js';
import type { CommandHandlerDeps } from '../commandRouter.js';
export declare function handleDoctor(deps: CommandHandlerDeps, _args: string, streamer: ResponseStreamer, _context: vscode.ChatContext, _token: vscode.CancellationToken): Promise<void>;
