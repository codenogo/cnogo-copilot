import type Database from 'better-sqlite3';
import type { AgentMessageListInput, AgentMessageReadInput, AgentMessageRow, AgentMessageSendInput } from '../types.js';
export declare class AgentMessageRepository {
    private readonly db;
    constructor(db: Database.Database);
    send(input: AgentMessageSendInput): AgentMessageRow;
    get(input: AgentMessageReadInput): AgentMessageRow | undefined;
    list(input: AgentMessageListInput): AgentMessageRow[];
    markRead(input: AgentMessageReadInput): AgentMessageRow;
}
