interface StackInfo {
    languages: string[];
    frameworks: string[];
    packageManager: string | null;
    testFramework: string | null;
    hasGit: boolean;
    hasCi: boolean;
    monorepo: boolean;
}
/**
 * Auto-detects the project stack and environment.
 * Used to provide context-aware defaults and suggestions.
 */
export declare class EnvironmentDetector {
    detect(): Promise<StackInfo>;
    private empty;
    private detectLanguages;
    private detectFrameworks;
    private detectPackageManager;
    private detectTestFramework;
    private detectCi;
    private detectMonorepo;
    private fileExists;
}
export {};
