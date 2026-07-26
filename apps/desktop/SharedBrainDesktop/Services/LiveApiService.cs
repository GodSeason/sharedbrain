using SharedBrainDesktop.Models;

namespace SharedBrainDesktop.Services;

public sealed class LiveApiService
{
    private readonly LiveRuntimeService _runtime;

    public LiveApiService(LiveRuntimeService runtime) => _runtime = runtime;

    public Task<LiveOverview> GetOverviewAsync(
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<LiveOverview>(
            "overview", new { }, cancellationToken);

    public Task<ProductionMode> GetProductionStatusAsync(
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<ProductionMode>(
            "production.status", new { }, cancellationToken);

    public Task<CloudCoreStatus> GetCloudStatusAsync(
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<CloudCoreStatus>(
            "cloud.status", new { }, cancellationToken);

    public Task<UniBrainGraphSnapshot> GetUniBrainSnapshotAsync(
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<UniBrainGraphSnapshot>(
            "unibrain.snapshot", new { }, cancellationToken);

    public Task<RewardSnapshot> GetRewardSnapshotAsync(
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<RewardSnapshot>(
            "reward.snapshot", new { }, cancellationToken);

    public Task<ChatHistory> GetChatHistoryAsync(
        string sessionId = "",
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<ChatHistory>(
            "chat.history",
            new
            {
                project_id = "sharedbrain",
                session_id = sessionId,
                limit = 80
            },
            cancellationToken);

    public Task<ChatEngineStatus> GetChatStatusAsync(
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<ChatEngineStatus>(
            "chat.status", new { }, cancellationToken);

    public Task<LocalModelCatalogResponse> GetLocalModelCatalogAsync(
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<LocalModelCatalogResponse>(
            "local.models.catalog", new { }, cancellationToken);

    public Task<CloudModelCatalogResponse> GetCloudModelCatalogAsync(
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<CloudModelCatalogResponse>(
            "cloud.models.catalog", new { }, cancellationToken);

    public Task<CloudModelConfigureResult> ConfigureCloudModelAsync(
        string provider,
        string model,
        string baseUrl,
        string apiKey,
        bool activateMoe = true,
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<CloudModelConfigureResult>(
            "cloud.models.configure",
            new
            {
                approved = true,
                provider,
                model,
                base_url = baseUrl,
                api_key = apiKey,
                activate_moe = activateMoe
            },
            cancellationToken);

    public Task<ChatEngineStatus> ActivateMoeRouterAsync(
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<ChatEngineStatus>(
            "chat.configure",
            new
            {
                provider = "moe-router",
                model = "auto-router"
            },
            cancellationToken);

    public Task<MoeRoutePreviewResult> PreviewMoeRouteAsync(
        string message,
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<MoeRoutePreviewResult>(
            "moe.route.preview",
            new
            {
                authorized = true,
                message
            },
            cancellationToken);

    public Task<LocalModelInstallResult> InstallLocalModelAsync(
        string modelId,
        int contextTokens = 0,
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<LocalModelInstallResult>(
            "local.models.install",
            new
            {
                approved = true,
                model_id = modelId,
                allow_runtime_install = true,
                allow_download = true,
                context_tokens = contextTokens
            },
            cancellationToken);

    public Task<LocalModelBenchmarkResult> BenchmarkLocalModelAsync(
        string modelId,
        int contextTokens = 0,
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<LocalModelBenchmarkResult>(
            "local.models.benchmark",
            new
            {
                model_id = modelId,
                context_tokens = contextTokens
            },
            cancellationToken);

    public Task<ChatEngineStatus> ConfigureChatAsync(
        string provider,
        string model,
        string baseUrl,
        string apiKeyEnv,
        string transientApiKey,
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<ChatEngineStatus>(
            "chat.configure",
            new
            {
                provider,
                model,
                base_url = baseUrl,
                api_key_env = apiKeyEnv,
                transient_api_key = transientApiKey
            },
            cancellationToken);

    public Task<ChatTurnResult> SendChatTurnAsync(
        string message,
        string sessionId = "",
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<ChatTurnResult>(
            "chat.turn",
            new
            {
                project_id = "sharedbrain",
                authorized = true,
                session_id = sessionId,
                message,
                acceptance_criteria = Array.Empty<string>(),
                auto_refine = true
            },
            cancellationToken);

    public Task<WorkspaceFilesResponse> GetWorkspaceFilesAsync(
        int limit = 500,
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<WorkspaceFilesResponse>(
            "workspace.files.list",
            new { limit },
            cancellationToken);

    public Task<WorkspaceFileReadResponse> ReadWorkspaceFileAsync(
        string path,
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<WorkspaceFileReadResponse>(
            "workspace.file.read",
            new { path },
            cancellationToken);

    public Task<WorkspaceSearchResponse> SearchWorkspaceAsync(
        string query,
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<WorkspaceSearchResponse>(
            "workspace.search",
            new { query },
            cancellationToken);

    public Task<WorkspacePatchProposal> PreviewWorkspaceDiffAsync(
        string path,
        string proposedContent,
        string reason,
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<WorkspacePatchProposal>(
            "workspace.diff.preview",
            new
            {
                path,
                proposed_content = proposedContent,
                reason
            },
            cancellationToken);

    public Task<WorkspacePatchProposal> ApplyWorkspacePatchAsync(
        string proposalId,
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<WorkspacePatchProposal>(
            "workspace.patch.apply",
            new
            {
                proposal_id = proposalId,
                approved = true
            },
            cancellationToken);

    public Task<WorkspaceTerminalSession> SpawnWorkspaceTerminalAsync(
        string agent,
        string title,
        string commandSummary,
        string markdownContext,
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<WorkspaceTerminalSession>(
            "workspace.terminal.spawn",
            new
            {
                approved = true,
                agent,
                title,
                command_summary = commandSummary,
                markdown_context = markdownContext
            },
            cancellationToken);

    public Task<JobCheckpointResponse> GetJobCheckpointsAsync(
        string jobId = "",
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<JobCheckpointResponse>(
            "job.checkpoint.list",
            new { job_id = jobId },
            cancellationToken);

    public Task<UniBrainTerminalSession> SpawnUniBrainTerminalAsync(
        string agent,
        string markdownContext,
        string graphNodeId,
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<UniBrainTerminalSession>(
            "unibrain.terminal.spawn",
            new
            {
                approved = true,
                agent,
                markdown_context = markdownContext,
                graph_node_id = graphNodeId
            },
            cancellationToken);

    public Task<object> ActivateAsync(
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<object>(
            "activate",
            new
            {
                accepted = true,
                workspace_root = _runtime.WorkspaceRoot,
                scopes = new
                {
                    system_metrics = true,
                    workspace_metadata = true,
                    workspace_text = true,
                    local_compute = true
                }
            },
            cancellationToken);

    public Task<object> SyncAsync(
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<object>("sync", new { }, cancellationToken);

    public Task<LiveProfile> DeactivateAsync(
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<LiveProfile>(
            "deactivate", new { }, cancellationToken);

    public Task<PairingCodeResponse> CreatePairingCodeAsync(
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<PairingCodeResponse>(
            "pairing.create", new { }, cancellationToken);

    public Task EnableNetworkAsync(
        CancellationToken cancellationToken = default) =>
        _runtime.EnableNetworkAsync(cancellationToken);

    public Task ConnectToCoreAsync(
        string coordinatorUrl,
        string pairingCode,
        string workspace,
        string nodeName,
        CancellationToken cancellationToken = default) =>
        _runtime.ConnectToCoreAsync(
            coordinatorUrl,
            pairingCode,
            workspace,
            nodeName,
            cancellationToken);

    public Task<bool> TryResumeNodeConnectionAsync(
        CancellationToken cancellationToken = default) =>
        _runtime.TryResumeNodeConnectionAsync(cancellationToken);

    public void StopNodeAgent() => _runtime.StopNodeAgent();

    public Task<object> SetComputePolicyAsync(
        ComputeNodeItem node,
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<object>(
            "compute.policy",
            new
            {
                node_id = node.Id,
                approved = true,
                mode = string.IsNullOrWhiteSpace(node.ResourceMode)
                    ? "balanced"
                    : node.ResourceMode,
                processing_enabled = node.ProcessingEnabled,
                max_cpu_cores = Math.Max(1, node.EffectiveMaxCpu),
                max_gpu_units = Math.Max(0, node.EffectiveMaxGpu),
                max_ram_gb = Math.Max(1, node.EffectiveMaxRam),
                maximum_temperature_c = Math.Max(1, node.MaximumTemperatureC),
                minimum_battery_percent = Math.Max(0, node.MinimumBatteryPercent)
            },
            cancellationToken);

    public Task<TraceImportResponse> ImportTraceFileAsync(
        string filePath,
        string sourceName,
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<TraceImportResponse>(
            "trace.import",
            new
            {
                authorized = true,
                approved = true,
                file_path = filePath,
                source = "desktop-import",
                source_name = sourceName
            },
            cancellationToken);

    public Task<SourceImportResponse> ImportAuthorizedSourceFileAsync(
        string filePath,
        string sourceName,
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<SourceImportResponse>(
            "source.import",
            new
            {
                authorized = true,
                approved = true,
                file_path = filePath,
                source = "desktop-authorized-source",
                source_name = sourceName
            },
            cancellationToken);

    public Task<object> RunCampaignAsync(
        string campaignId,
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<object>(
            "campaign.run",
            new { campaign_id = campaignId },
            cancellationToken);

    public Task<object> DecideCampaignAsync(
        string campaignId,
        string decision,
        string reason,
        CancellationToken cancellationToken = default) =>
        _runtime.InvokeAsync<object>(
            "campaign.decide",
            new
            {
                campaign_id = campaignId,
                decision,
                reason,
                criteria = Array.Empty<string>(),
                approved = true
            },
            cancellationToken);
}
