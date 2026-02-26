import { ArtifactType, ContextArtifact, PlanArtifact, SummaryArtifact, ReviewArtifact, VerifyArtifact } from '../types/index.js';
type ArtifactData = ContextArtifact | PlanArtifact | SummaryArtifact | ReviewArtifact | VerifyArtifact;
export declare class ArtifactRenderer {
    render(type: ArtifactType, data: ArtifactData): string;
    private renderContext;
    private renderPlan;
    private renderSummary;
    private renderReview;
    private renderVerify;
}
export {};
