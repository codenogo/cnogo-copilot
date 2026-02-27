export declare function runCommand(command: string, cwd: string): Promise<{
    command: string;
    result: 'pass' | 'fail';
    output: string;
}>;
