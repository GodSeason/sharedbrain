using System.Text.Json.Serialization;

namespace SharedBrainDesktop.Models;

public sealed class LiveOverview
{
    [JsonPropertyName("profile")] public LiveProfile Profile { get; set; } = new();
    [JsonPropertyName("metrics")] public LiveMetrics Metrics { get; set; } = new();
    [JsonPropertyName("sources")] public List<DataSourceItem> Sources { get; set; } = [];
    [JsonPropertyName("memory_units")] public List<MemoryUnitItem> MemoryUnits { get; set; } = [];
    [JsonPropertyName("context_packs")] public List<ContextPackItem> ContextPacks { get; set; } = [];
    [JsonPropertyName("compute_nodes")] public List<ComputeNodeItem> ComputeNodes { get; set; } = [];
    [JsonPropertyName("jobs")] public List<ComputeJobItem> Jobs { get; set; } = [];
    [JsonPropertyName("job_checkpoints")] public List<JobCheckpointItem> JobCheckpoints { get; set; } = [];
    [JsonPropertyName("results")] public List<JobResultItem> Results { get; set; } = [];
    [JsonPropertyName("verifications")] public List<VerificationItem> Verifications { get; set; } = [];
    [JsonPropertyName("campaigns")] public List<CampaignItem> Campaigns { get; set; } = [];
    [JsonPropertyName("campaign_agents")] public List<CampaignAgentItem> CampaignAgents { get; set; } = [];
    [JsonPropertyName("work_receipts")] public List<WorkReceiptItem> WorkReceipts { get; set; } = [];
    [JsonPropertyName("rewards")] public RewardSnapshot Rewards { get; set; } = new();
    [JsonPropertyName("telemetry")] public TelemetrySummary Telemetry { get; set; } = new();
    [JsonPropertyName("trace")] public LiveTrace Trace { get; set; } = new();
    [JsonPropertyName("production")] public ProductionMode Production { get; set; } = new();
    [JsonPropertyName("cloud")] public CloudCoreStatus Cloud { get; set; } = new();
    [JsonPropertyName("activity")] public List<ActivityItem> Activity { get; set; } = [];
    [JsonPropertyName("pairing")] public PairingInfo Pairing { get; set; } = new();
}

public sealed class ProductionMode
{
    [JsonPropertyName("product_mode")] public string ProductMode { get; set; } = "production-desktop";
    [JsonPropertyName("economic_mode")] public string EconomicMode { get; set; } = "production-ledger-locked";
    [JsonPropertyName("cloud_mode")] public string CloudMode { get; set; } = "control-plane-ready";
    public string Label => "Produto ativo · SBR com transferência bloqueada";
}

public sealed class CloudCoreStatus
{
    [JsonPropertyName("url")] public string Url { get; set; } = "";
    [JsonPropertyName("status")] public string Status { get; set; } = "";
    [JsonPropertyName("mode")] public string Mode { get; set; } = "";
    [JsonPropertyName("worker_id")] public string WorkerId { get; set; } = "";
    [JsonPropertyName("workspace_authority")] public string WorkspaceAuthority { get; set; } = "local";
    public string StatusLabel => Status switch
    {
        "connected" => "Conectado ao núcleo cloud",
        "ready" => "Pronto para ativar",
        "offline" => "Offline",
        _ => Status
    };
}

public sealed class LiveProfile
{
    [JsonPropertyName("name")] public string Name { get; set; } = "SharedBrain";
    [JsonPropertyName("mode")] public string Mode { get; set; } = "local-live";
    [JsonPropertyName("active")] public bool Active { get; set; }
    [JsonPropertyName("synthetic_only")] public bool SyntheticOnly { get; set; }
    [JsonPropertyName("network_enabled")] public bool NetworkEnabled { get; set; }
    [JsonPropertyName("workspace_root")] public string WorkspaceRoot { get; set; } = "";
    [JsonPropertyName("state_root")] public string StateRoot { get; set; } = "";
    [JsonPropertyName("consent_version")] public string ConsentVersion { get; set; } = "";
    public string ModeLabel => Active ? "Ativo neste computador" : "Aguardando ativação";
}

public sealed class LiveMetrics
{
    [JsonPropertyName("sources")] public int Sources { get; set; }
    [JsonPropertyName("data_objects")] public int DataObjects { get; set; }
    [JsonPropertyName("memory_units")] public int MemoryUnits { get; set; }
    [JsonPropertyName("context_packs")] public int ContextPacks { get; set; }
    [JsonPropertyName("trace_nodes")] public int TraceNodes { get; set; }
    [JsonPropertyName("trace_edges")] public int TraceEdges { get; set; }
    [JsonPropertyName("compute_nodes")] public int ComputeNodes { get; set; }
    [JsonPropertyName("online_nodes")] public int OnlineNodes { get; set; }
    [JsonPropertyName("jobs")] public int Jobs { get; set; }
    [JsonPropertyName("job_checkpoints")] public int JobCheckpoints { get; set; }
    [JsonPropertyName("campaigns")] public int Campaigns { get; set; }
    [JsonPropertyName("active_campaigns")] public int ActiveCampaigns { get; set; }
    [JsonPropertyName("accepted_receipts")] public int AcceptedReceipts { get; set; }
    [JsonPropertyName("rejected_receipts")] public int RejectedReceipts { get; set; }
    [JsonPropertyName("reward_blocks")] public int RewardBlocks { get; set; }
    [JsonPropertyName("simulated_supply")] public double SimulatedSupply { get; set; }
    [JsonPropertyName("issued_supply")] public double IssuedSupply { get; set; }
    [JsonPropertyName("accepted_results")] public int AcceptedResults { get; set; }
    [JsonPropertyName("rejected_results")] public int RejectedResults { get; set; }
    [JsonPropertyName("total_points")] public int TotalPoints { get; set; }
    [JsonPropertyName("baseline_tokens")] public int BaselineTokens { get; set; }
    [JsonPropertyName("compiled_tokens")] public int CompiledTokens { get; set; }
    [JsonPropertyName("token_savings")] public int TokenSavings { get; set; }
    [JsonPropertyName("savings_ratio")] public double SavingsRatio { get; set; }
    [JsonPropertyName("baseline_quality")] public double BaselineQuality { get; set; }
    [JsonPropertyName("compiled_quality")] public double CompiledQuality { get; set; }
    [JsonPropertyName("workspace_files")] public int WorkspaceFiles { get; set; }
    [JsonPropertyName("indexed_bytes")] public long IndexedBytes { get; set; }
    [JsonPropertyName("useful_signals")] public int UsefulSignals { get; set; }

    public string SavingsPercent => $"{SavingsRatio:P1}";
    public string QualityComparison => $"{CompiledQuality:P0} / {BaselineQuality:P0}";
    public string SourcesLabel => $"de {Sources} fontes";
    public string JobsLabel => $"{Jobs} jobs processados";
    public string QualityComparisonLabel => $"Qualidade compilada / baseline: {QualityComparison}";
    public string TokenSavingsLabel => TokenSavings.ToString("N0");
    public string UsefulSignalsLabel => $"{UsefulSignals} sinais do projeto";
    public string IndexedSizeLabel => IndexedBytes switch
    {
        >= 1024L * 1024L * 1024L => $"{IndexedBytes / 1024d / 1024d / 1024d:N1} GB",
        >= 1024L * 1024L => $"{IndexedBytes / 1024d / 1024d:N1} MB",
        >= 1024L => $"{IndexedBytes / 1024d:N1} KB",
        _ => $"{IndexedBytes:N0} B"
    };
}

public sealed class DataSourceItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("name")] public string Name { get; set; } = "";
    [JsonPropertyName("kind")] public string Kind { get; set; } = "";
    [JsonPropertyName("layer")] public string Layer { get; set; } = "";
    [JsonPropertyName("status")] public string Status { get; set; } = "";
    public string LayerLabel => Layer switch { "device" => "Dispositivo", "tenant" => "Empresa", "global" => "Global", _ => Layer };
    public string StatusLabel => Status switch { "active" => "Ativa", "disabled" => "Desativada", _ => Status };
}

public sealed class MemoryUnitItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("kind")] public string Kind { get; set; } = "";
    [JsonPropertyName("content")] public string Content { get; set; } = "";
    [JsonPropertyName("layer")] public string Layer { get; set; } = "";
    [JsonPropertyName("confidence")] public double Confidence { get; set; }
    [JsonPropertyName("version")] public int Version { get; set; }
    public string KindLabel => Kind switch { "fact" => "Fato", "preference" => "Preferência", "decision" => "Decisão", "evidence" => "Evidência", "summary" => "Resumo", _ => Kind };
}

public sealed class ContextPackItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("query")] public string Query { get; set; } = "";
    [JsonPropertyName("baseline_tokens")] public int BaselineTokens { get; set; }
    [JsonPropertyName("compiled_tokens")] public int CompiledTokens { get; set; }
    [JsonPropertyName("token_savings")] public int TokenSavings { get; set; }
    [JsonPropertyName("savings_ratio")] public double SavingsRatio { get; set; }
    [JsonPropertyName("baseline_quality")] public double BaselineQuality { get; set; }
    [JsonPropertyName("compiled_quality")] public double CompiledQuality { get; set; }
    [JsonPropertyName("status")] public string Status { get; set; } = "";
    public string SavingsLabel => $"{TokenSavings} tokens · {SavingsRatio:P0}";
    public string QualityLabel => $"Qualidade {CompiledQuality:P0}";
}

public sealed class ContextDeliveryItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("context_pack_id")] public string ContextPackId { get; set; } = "";
    [JsonPropertyName("application")] public string Application { get; set; } = "";
    [JsonPropertyName("status")] public string Status { get; set; } = "";
    [JsonPropertyName("token_budget")] public int TokenBudget { get; set; }
}

public sealed class ChatHistory
{
    [JsonPropertyName("project_id")] public string ProjectId { get; set; } = "";
    [JsonPropertyName("session_id")] public string SessionId { get; set; } = "";
    [JsonPropertyName("sessions")] public List<ChatSessionItem> Sessions { get; set; } = [];
    [JsonPropertyName("messages")] public List<ChatMessageItem> Messages { get; set; } = [];
}

public sealed class ChatSessionItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("message_count")] public int MessageCount { get; set; }
}

public sealed class ChatEngineStatus
{
    [JsonPropertyName("project_id")] public string ProjectId { get; set; } = "";
    [JsonPropertyName("provider")] public string Provider { get; set; } = "none";
    [JsonPropertyName("model")] public string Model { get; set; } = "";
    [JsonPropertyName("base_url")] public string BaseUrl { get; set; } = "";
    [JsonPropertyName("api_key_env")] public string ApiKeyEnv { get; set; } = "OPENAI_API_KEY";
    [JsonPropertyName("cloud_provider")] public string CloudProvider { get; set; } = "";
    [JsonPropertyName("secret_ref")] public string SecretRef { get; set; } = "";
    [JsonPropertyName("runtime")] public string Runtime { get; set; } = "";
    [JsonPropertyName("model_id")] public string ModelId { get; set; } = "";
    [JsonPropertyName("quantization")] public string Quantization { get; set; } = "";
    [JsonPropertyName("context_tokens")] public int ContextTokens { get; set; }
    [JsonPropertyName("endpoint")] public string Endpoint { get; set; } = "";
    [JsonPropertyName("installed_path")] public string InstalledPath { get; set; } = "";
    [JsonPropertyName("connected")] public bool Connected { get; set; }
    [JsonPropertyName("needs_setup")] public bool NeedsSetup { get; set; } = true;
    [JsonPropertyName("label")] public string Label { get; set; } = "Nenhum modelo conectado";
    [JsonPropertyName("status")] public string Status { get; set; } = "needs_setup";
    [JsonPropertyName("secret_persisted")] public bool SecretPersisted { get; set; }
    [JsonPropertyName("connectors")] public List<ChatConnectorOption> Connectors { get; set; } = [];
    public string StatusLabel => Connected
        ? $"{Label}{(string.IsNullOrWhiteSpace(Model) ? "" : $" · {Model}")}"
        : "Conecte um modelo para responder";
}

public sealed class ChatConnectorOption
{
    [JsonPropertyName("provider")] public string Provider { get; set; } = "";
    [JsonPropertyName("label")] public string Label { get; set; } = "";
    [JsonPropertyName("description")] public string Description { get; set; } = "";
}

public sealed class CloudModelCatalogResponse
{
    [JsonPropertyName("project_id")] public string ProjectId { get; set; } = "";
    [JsonPropertyName("policy")] public MoePolicy Policy { get; set; } = new();
    [JsonPropertyName("providers")] public List<CloudModelProviderItem> Providers { get; set; } = [];
    [JsonPropertyName("accounts")] public List<CloudModelAccount> Accounts { get; set; } = [];
}

public sealed class CloudModelStatusResponse
{
    [JsonPropertyName("project_id")] public string ProjectId { get; set; } = "";
    [JsonPropertyName("configured")] public List<CloudModelAccount> Configured { get; set; } = [];
    [JsonPropertyName("providers")] public List<CloudModelProviderItem> Providers { get; set; } = [];
    [JsonPropertyName("policy")] public MoePolicy Policy { get; set; } = new();
    [JsonPropertyName("chat")] public ChatEngineStatus Chat { get; set; } = new();
}

public sealed class CloudModelConfigureResult
{
    [JsonPropertyName("account")] public CloudModelAccount Account { get; set; } = new();
    [JsonPropertyName("status")] public CloudModelStatusResponse Status { get; set; } = new();
}

public sealed class CloudModelProviderItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("label")] public string Label { get; set; } = "";
    [JsonPropertyName("provider")] public string Provider { get; set; } = "";
    [JsonPropertyName("kind")] public string Kind { get; set; } = "";
    [JsonPropertyName("default_base_url")] public string DefaultBaseUrl { get; set; } = "";
    [JsonPropertyName("base_url")] public string BaseUrl { get; set; } = "";
    [JsonPropertyName("api_key_env")] public string ApiKeyEnv { get; set; } = "";
    [JsonPropertyName("description")] public string Description { get; set; } = "";
    [JsonPropertyName("roles")] public List<string> Roles { get; set; } = [];
    [JsonPropertyName("default_model")] public string DefaultModel { get; set; } = "";
    [JsonPropertyName("selected_model")] public string SelectedModel { get; set; } = "";
    [JsonPropertyName("models")] public List<CloudModelOption> Models { get; set; } = [];
    [JsonPropertyName("configured")] public bool Configured { get; set; }
    [JsonPropertyName("enabled")] public bool Enabled { get; set; } = true;
    [JsonPropertyName("secret_ref")] public string SecretRef { get; set; } = "";
    [JsonPropertyName("secret_last_four")] public string SecretLastFour { get; set; } = "";
    [JsonPropertyName("secret_persisted")] public bool SecretPersisted { get; set; }
    [JsonPropertyName("status")] public string Status { get; set; } = "not_configured";
    public string TitleLabel => Configured ? $"{Label} · conectado" : Label;
    public string ModelLabel => string.IsNullOrWhiteSpace(SelectedModel)
        ? DefaultModel
        : SelectedModel;
    public string StatusLabel => Configured
        ? $"Chave protegida{(string.IsNullOrWhiteSpace(SecretLastFour) ? "" : $" · ••••{SecretLastFour}")}"
        : "Conectar BYOK";
    public string RolesLabel => Roles.Count == 0 ? Description : string.Join(" · ", Roles.Take(4));
}

public sealed class CloudModelOption
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("label")] public string Label { get; set; } = "";
    [JsonPropertyName("role")] public string Role { get; set; } = "";
    [JsonPropertyName("context_max_tokens")] public int ContextMaxTokens { get; set; }
    [JsonPropertyName("recommended_for")] public string RecommendedFor { get; set; } = "";
}

public sealed class CloudModelAccount
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("project_id")] public string ProjectId { get; set; } = "";
    [JsonPropertyName("provider")] public string Provider { get; set; } = "";
    [JsonPropertyName("label")] public string Label { get; set; } = "";
    [JsonPropertyName("base_url")] public string BaseUrl { get; set; } = "";
    [JsonPropertyName("model")] public string Model { get; set; } = "";
    [JsonPropertyName("enabled")] public bool Enabled { get; set; } = true;
    [JsonPropertyName("configured")] public bool Configured { get; set; }
    [JsonPropertyName("secret_ref")] public string SecretRef { get; set; } = "";
    [JsonPropertyName("secret_last_four")] public string SecretLastFour { get; set; } = "";
    [JsonPropertyName("secret_persisted")] public bool SecretPersisted { get; set; }
    [JsonPropertyName("status")] public string Status { get; set; } = "";
    public string SummaryLabel => $"{Label} · {Model}";
}

public sealed class MoePolicy
{
    [JsonPropertyName("id")] public string Id { get; set; } = "moe_policy_sharedbrain";
    [JsonPropertyName("project_id")] public string ProjectId { get; set; } = "sharedbrain";
    [JsonPropertyName("enabled")] public bool Enabled { get; set; } = true;
    [JsonPropertyName("privacy_mode")] public string PrivacyMode { get; set; } = "repo-wide-redacted";
    [JsonPropertyName("repo_wide_auto")] public bool RepoWideAuto { get; set; } = true;
    [JsonPropertyName("max_cloud_context_tokens")] public int MaxCloudContextTokens { get; set; }
    [JsonPropertyName("max_files_per_export")] public int MaxFilesPerExport { get; set; }
    [JsonPropertyName("max_cost_usd_per_turn")] public double MaxCostUsdPerTurn { get; set; }
}

public sealed class MoeRoutePreviewResult
{
    [JsonPropertyName("project_id")] public string ProjectId { get; set; } = "";
    [JsonPropertyName("route_plan")] public MoeRoutePlan RoutePlan { get; set; } = new();
    [JsonPropertyName("context_pack")] public ContextPackItem ContextPack { get; set; } = new();
}

public sealed class MoeRoutePlan
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("route_type")] public string RouteType { get; set; } = "";
    [JsonPropertyName("provider")] public string Provider { get; set; } = "";
    [JsonPropertyName("provider_label")] public string ProviderLabel { get; set; } = "";
    [JsonPropertyName("model")] public string Model { get; set; } = "";
    [JsonPropertyName("reason")] public string Reason { get; set; } = "";
    [JsonPropertyName("privacy_mode")] public string PrivacyMode { get; set; } = "";
    [JsonPropertyName("repo_context_mode")] public string RepoContextMode { get; set; } = "";
    [JsonPropertyName("estimated_context_tokens")] public int EstimatedContextTokens { get; set; }
    [JsonPropertyName("fallback_from")] public string FallbackFrom { get; set; } = "";
    [JsonPropertyName("alternatives")] public List<MoeRouteAlternative> Alternatives { get; set; } = [];
    public string SummaryLabel => string.IsNullOrWhiteSpace(Provider)
        ? "MOE Auto"
        : $"{ProviderLabel} · {Model} · {RouteType.Replace("_", " ")}";
}

public sealed class MoeRouteAlternative
{
    [JsonPropertyName("provider")] public string Provider { get; set; } = "";
    [JsonPropertyName("model")] public string Model { get; set; } = "";
    [JsonPropertyName("configured")] public bool Configured { get; set; }
}

public sealed class LocalModelCatalogResponse
{
    [JsonPropertyName("project_id")] public string ProjectId { get; set; } = "";
    [JsonPropertyName("host")] public LocalModelHost Host { get; set; } = new();
    [JsonPropertyName("runtimes")] public List<LocalModelRuntimeItem> Runtimes { get; set; } = [];
    [JsonPropertyName("models")] public List<LocalModelItem> Models { get; set; } = [];
    [JsonPropertyName("recommended")] public LocalModelItem Recommended { get; set; } = new();
    [JsonPropertyName("installed")] public List<object> Installed { get; set; } = [];
    [JsonPropertyName("updated_at")] public string UpdatedAt { get; set; } = "";
}

public sealed class LocalModelHost
{
    [JsonPropertyName("hostname")] public string Hostname { get; set; } = "";
    [JsonPropertyName("platform")] public string Platform { get; set; } = "";
    [JsonPropertyName("architecture")] public string Architecture { get; set; } = "";
    [JsonPropertyName("cpu_cores")] public int CpuCores { get; set; }
    [JsonPropertyName("cpu_model")] public string CpuModel { get; set; } = "";
    [JsonPropertyName("ram_gb")] public double RamGb { get; set; }
    [JsonPropertyName("free_ram_gb")] public double FreeRamGb { get; set; }
    [JsonPropertyName("disk_free_gb")] public double DiskFreeGb { get; set; }
    [JsonPropertyName("gpu_units")] public int GpuUnits { get; set; }
    [JsonPropertyName("gpu_vram_gb")] public double GpuVramGb { get; set; }
    [JsonPropertyName("gpu_label")] public string GpuLabel { get; set; } = "";
    public string HostLabel => FreeRamGb > 0
        ? $"{CpuCores} CPU · {RamGb:N1} GB RAM ({FreeRamGb:N1} GB livre) · {DiskFreeGb:N1} GB disco"
        : $"{CpuCores} CPU · {RamGb:N1} GB RAM · {DiskFreeGb:N1} GB livres";
    public string GpuLabelText => GpuUnits > 0
        ? $"{GpuUnits} GPU · {GpuVramGb:N1} GB VRAM"
        : "Sem GPU dedicada detectada";
}

public sealed class LocalModelRuntimeItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("name")] public string Name { get; set; } = "";
    [JsonPropertyName("kind")] public string Kind { get; set; } = "";
    [JsonPropertyName("open_source")] public bool OpenSource { get; set; }
    [JsonPropertyName("license")] public string License { get; set; } = "";
    [JsonPropertyName("install_mode")] public string InstallMode { get; set; } = "";
    [JsonPropertyName("endpoint")] public string Endpoint { get; set; } = "";
    [JsonPropertyName("description")] public string Description { get; set; } = "";
    [JsonPropertyName("available")] public bool Available { get; set; }
    [JsonPropertyName("recommended")] public bool Recommended { get; set; }
    public string TitleLabel => Recommended ? $"{Name} · recomendado" : Name;
    public string MetaLabel => $"{Kind} · {License} · {InstallMode}";
    public string EndpointLabel => string.IsNullOrWhiteSpace(Endpoint)
        ? "Sem endpoint padrão"
        : Endpoint;
}

public sealed class LocalModelItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("runtime")] public string Runtime { get; set; } = "";
    [JsonPropertyName("runtime_model")] public string RuntimeModel { get; set; } = "";
    [JsonPropertyName("display_name")] public string DisplayName { get; set; } = "";
    [JsonPropertyName("family")] public string Family { get; set; } = "";
    [JsonPropertyName("category")] public string Category { get; set; } = "";
    [JsonPropertyName("role")] public string Role { get; set; } = "";
    [JsonPropertyName("license")] public string License { get; set; } = "";
    [JsonPropertyName("open_source")] public bool OpenSource { get; set; }
    [JsonPropertyName("open_weights")] public bool OpenWeights { get; set; }
    [JsonPropertyName("context_max_tokens")] public int ContextMaxTokens { get; set; }
    [JsonPropertyName("context_recommended_tokens")] public int ContextRecommendedTokens { get; set; }
    [JsonPropertyName("runtime_ram_gb")] public double RuntimeRamGb { get; set; }
    [JsonPropertyName("min_ram_gb")] public double MinRamGb { get; set; }
    [JsonPropertyName("recommended_ram_gb")] public double RecommendedRamGb { get; set; }
    [JsonPropertyName("disk_gb")] public double DiskGb { get; set; }
    [JsonPropertyName("quantization")] public string Quantization { get; set; } = "";
    [JsonPropertyName("speed_estimate")] public string SpeedEstimate { get; set; } = "";
    [JsonPropertyName("source_url")] public string SourceUrl { get; set; } = "";
    [JsonPropertyName("installed")] public bool Installed { get; set; }
    [JsonPropertyName("running")] public bool Running { get; set; }
    [JsonPropertyName("install_status")] public string InstallStatus { get; set; } = "not_installed";
    [JsonPropertyName("endpoint")] public string Endpoint { get; set; } = "";
    [JsonPropertyName("installed_path")] public string InstalledPath { get; set; } = "";
    [JsonPropertyName("is_recommended")] public bool IsRecommended { get; set; }
    [JsonPropertyName("can_install")] public bool CanInstall { get; set; } = true;
    [JsonPropertyName("fit_status")] public string FitStatus { get; set; } = "";
    [JsonPropertyName("fit_reasons")] public List<string> FitReasons { get; set; } = [];
    [JsonPropertyName("mining_label")] public string MiningLabel { get; set; } = "";
    [JsonPropertyName("resource_label")] public string ResourceLabel { get; set; } = "";
    [JsonPropertyName("openness_label")] public string OpennessLabel { get; set; } = "";

    public string TitleLabel => IsRecommended ? $"{DisplayName} · recomendado" : DisplayName;
    public string CategoryLabel => $"{Category} · {Runtime}";
    public string FitLabel => FitStatus switch
    {
        "recommended" => "Roda bem neste nó",
        "limited" => "Compatível com contexto reduzido",
        "blocked" => FitReasons.Count > 0 ? $"Não recomendado: {string.Join("; ", FitReasons)}" : "Não recomendado neste nó",
        _ => FitStatus
    };
    public string InstallActionLabel => Running
        ? "Usando no Chat"
        : Installed
            ? "Usar no Chat"
            : CanInstall
                ? "Instalar e usar"
                : "Indisponível";
    public string StatusLabel => InstallStatus switch
    {
        "running" => "Rodando localmente",
        "installed" => "Instalado",
        "installing" => "Instalando",
        "runtime_missing" => "Runtime precisa ser instalado",
        "ready_to_install" => "Pronto para baixar",
        "manual_required" => "Instalação manual",
        "error" => "Erro",
        _ => "Não instalado"
    };
}

public sealed class LocalModelInstallResult
{
    [JsonPropertyName("project_id")] public string ProjectId { get; set; } = "";
    [JsonPropertyName("status")] public string Status { get; set; } = "";
    [JsonPropertyName("model")] public LocalModelItem Model { get; set; } = new();
    [JsonPropertyName("install")] public object? Install { get; set; }
    [JsonPropertyName("chat")] public ChatEngineStatus? Chat { get; set; }
    public string StatusLabel => Status switch
    {
        "running" => "Modelo local instalado e conectado ao Chat.",
        "installed" => "Modelo local instalado e conectado ao Chat.",
        "runtime_missing" => "Instale o runtime indicado para continuar.",
        "ready_to_install" => "Confirme o download para concluir.",
        "manual_required" => "Este runtime exige instalação manual.",
        _ => Status
    };
}

public sealed class LocalModelBenchmarkResult
{
    [JsonPropertyName("project_id")] public string ProjectId { get; set; } = "";
    [JsonPropertyName("model_id")] public string ModelId { get; set; } = "";
    [JsonPropertyName("runtime")] public string Runtime { get; set; } = "";
    [JsonPropertyName("context_tokens")] public int ContextTokens { get; set; }
    [JsonPropertyName("status")] public string Status { get; set; } = "";
    [JsonPropertyName("tokens_per_second")] public double TokensPerSecond { get; set; }
    [JsonPropertyName("first_token_ms")] public double FirstTokenMs { get; set; }
    [JsonPropertyName("note")] public string Note { get; set; } = "";
    public string SummaryLabel => $"{TokensPerSecond:N1} tokens/s · contexto {ContextTokens:N0}";
}

public sealed class ChatTurnResult
{
    [JsonPropertyName("session_id")] public string SessionId { get; set; } = "";
    [JsonPropertyName("user_message")] public ChatMessageItem? UserMessage { get; set; }
    [JsonPropertyName("assistant_message")] public ChatMessageItem? AssistantMessage { get; set; }
    [JsonPropertyName("context_pack")] public ContextPackItem ContextPack { get; set; } = new();
    [JsonPropertyName("delivery")] public ContextDeliveryItem Delivery { get; set; } = new();
    [JsonPropertyName("campaign")] public CampaignItem Campaign { get; set; } = new();
    [JsonPropertyName("structured_response")] public StructuredChatResponse StructuredResponse { get; set; } = new();
    [JsonPropertyName("route_plan")] public MoeRoutePlan RoutePlan { get; set; } = new();
    [JsonPropertyName("expert_runs")] public List<ExpertRunItem> ExpertRuns { get; set; } = [];
    [JsonPropertyName("context_export")] public ContextExportSummary? ContextExport { get; set; }
    [JsonPropertyName("provider_usage")] public ProviderUsage ProviderUsage { get; set; } = new();
}

public sealed class ExpertRunItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("specialist")] public string Specialist { get; set; } = "";
    [JsonPropertyName("status")] public string Status { get; set; } = "";
    [JsonPropertyName("summary")] public string Summary { get; set; } = "";
    [JsonPropertyName("tool_call_id")] public string ToolCallId { get; set; } = "";
    public string SummaryLabel => string.IsNullOrWhiteSpace(Specialist)
        ? Status
        : $"{Specialist} · {Status}";
}

public sealed class ContextExportSummary
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("mode")] public string Mode { get; set; } = "";
    [JsonPropertyName("file_count")] public int FileCount { get; set; }
    [JsonPropertyName("tokens_estimate")] public int TokensEstimate { get; set; }
    [JsonPropertyName("content_hash")] public string ContentHash { get; set; } = "";
    [JsonPropertyName("redaction_status")] public string RedactionStatus { get; set; } = "";
    [JsonPropertyName("files")] public List<ContextExportFile> Files { get; set; } = [];
    public string SummaryLabel => FileCount > 0
        ? $"{FileCount} arquivos · {TokensEstimate:N0} tokens · {RedactionStatus}"
        : "ContextPack sem exportação ampla";
}

public sealed class ContextExportFile
{
    [JsonPropertyName("path")] public string Path { get; set; } = "";
    [JsonPropertyName("language")] public string Language { get; set; } = "";
    [JsonPropertyName("size_bytes")] public long SizeBytes { get; set; }
    [JsonPropertyName("visible_hash")] public string VisibleHash { get; set; } = "";
    [JsonPropertyName("redacted")] public bool Redacted { get; set; }
    [JsonPropertyName("truncated")] public bool Truncated { get; set; }
}

public sealed class ProviderUsage
{
    [JsonPropertyName("provider")] public string Provider { get; set; } = "";
    [JsonPropertyName("model")] public string Model { get; set; } = "";
    [JsonPropertyName("route_type")] public string RouteType { get; set; } = "";
    [JsonPropertyName("invocation_id")] public string InvocationId { get; set; } = "";
    [JsonPropertyName("input_tokens")] public int InputTokens { get; set; }
    [JsonPropertyName("output_tokens")] public int OutputTokens { get; set; }
    [JsonPropertyName("total_tokens")] public int TotalTokens { get; set; }
    [JsonPropertyName("cost_usd")] public double CostUsd { get; set; }
    public string SummaryLabel => string.IsNullOrWhiteSpace(Provider)
        ? "Uso do modelo será registrado"
        : $"{Provider} · {Model} · {InputTokens + OutputTokens:N0} tokens";
}

public sealed class ChatMessageItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("session_id")] public string SessionId { get; set; } = "";
    [JsonPropertyName("run_id")] public string RunId { get; set; } = "";
    [JsonPropertyName("role")] public string Role { get; set; } = "";
    [JsonPropertyName("content")] public string Content { get; set; } = "";
    [JsonPropertyName("created_at")] public string CreatedAt { get; set; } = "";
    [JsonPropertyName("context_pack_id")] public string ContextPackId { get; set; } = "";
    [JsonPropertyName("delivery_id")] public string DeliveryId { get; set; } = "";
    [JsonPropertyName("campaign_id")] public string CampaignId { get; set; } = "";
    [JsonPropertyName("model")] public string Model { get; set; } = "";
    [JsonPropertyName("source")] public string Source { get; set; } = "";
    [JsonPropertyName("structured_response")] public StructuredChatResponse StructuredResponse { get; set; } = new();
    public bool IsAssistant => Role == "assistant";
    public bool IsUser => Role == "user";
    public string RoleLabel => Role switch
    {
        "assistant" => "SharedBrain",
        "user" => "Você",
        _ => Role
    };
    public string MetaLabel
    {
        get
        {
            var parts = new List<string>();
            if (!string.IsNullOrWhiteSpace(ContextPackId)) parts.Add($"ContextPack {Short(ContextPackId)}");
            if (!string.IsNullOrWhiteSpace(CampaignId)) parts.Add($"Campanha {Short(CampaignId)}");
            if (!string.IsNullOrWhiteSpace(Model)) parts.Add(Model);
            return string.Join(" · ", parts);
        }
    }
    public string ThinkingLabel => !string.IsNullOrWhiteSpace(ContextPackId)
        ? "ContextPack preparado ›"
        : "SharedBrain pensou ›";
    public string TimeLabel => DateTimeOffset.TryParse(CreatedAt, out var value)
        ? value.ToLocalTime().ToString("dd/MM HH:mm")
        : "";
    private static string Short(string value) =>
        value.Length <= 12 ? value : value[..12];
}

public sealed class StructuredChatResponse
{
    [JsonPropertyName("answer")] public string Answer { get; set; } = "";
    [JsonPropertyName("context_used")] public List<string> ContextUsed { get; set; } = [];
    [JsonPropertyName("evidence")] public List<string> Evidence { get; set; } = [];
    [JsonPropertyName("next_actions")] public List<string> NextActions { get; set; } = [];
    [JsonPropertyName("risk_flags")] public List<string> RiskFlags { get; set; } = [];
    [JsonPropertyName("campaign_seed")] public ChatCampaignSeed CampaignSeed { get; set; } = new();
    [JsonPropertyName("source_format")] public string SourceFormat { get; set; } = "";
}

public sealed class ChatCampaignSeed
{
    [JsonPropertyName("objective")] public string Objective { get; set; } = "";
    [JsonPropertyName("specialists")] public List<string> Specialists { get; set; } = [];
    [JsonPropertyName("checkpoints")] public List<string> Checkpoints { get; set; } = [];
}

public sealed class ComputeNodeItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("name")] public string Name { get; set; } = "";
    [JsonPropertyName("owner")] public string Owner { get; set; } = "";
    [JsonPropertyName("class")] public string Class { get; set; } = "";
    [JsonPropertyName("cpu_cores")] public int CpuCores { get; set; }
    [JsonPropertyName("gpu_units")] public int GpuUnits { get; set; }
    [JsonPropertyName("ram_gb")] public int RamGb { get; set; }
    [JsonPropertyName("trust_score")] public double TrustScore { get; set; }
    [JsonPropertyName("status")] public string Status { get; set; } = "";
    [JsonPropertyName("behavior")] public string Behavior { get; set; } = "";
    [JsonPropertyName("kind")] public string Kind { get; set; } = "";
    [JsonPropertyName("platform")] public string Platform { get; set; } = "";
    [JsonPropertyName("last_seen_at")] public string LastSeenAt { get; set; } = "";
    [JsonPropertyName("load")] public double Load { get; set; }
    [JsonPropertyName("resource_mode")] public string ResourceMode { get; set; } = "balanced";
    [JsonPropertyName("processing_enabled")] public bool ProcessingEnabled { get; set; } = true;
    [JsonPropertyName("max_cpu_cores")] public int MaxCpuCores { get; set; }
    [JsonPropertyName("max_gpu_units")] public int MaxGpuUnits { get; set; } = -1;
    [JsonPropertyName("max_ram_gb")] public int MaxRamGb { get; set; }
    [JsonPropertyName("battery_percent")] public double BatteryPercent { get; set; } = 100;
    [JsonPropertyName("temperature_c")] public double TemperatureC { get; set; }
    [JsonPropertyName("maximum_temperature_c")] public double MaximumTemperatureC { get; set; } = 85;
    [JsonPropertyName("minimum_battery_percent")] public double MinimumBatteryPercent { get; set; } = 20;
    public string CapacityLabel => $"{CpuCores} CPU · {GpuUnits} GPU · {RamGb} GB";
    public int EffectiveMaxCpu => MaxCpuCores > 0 ? MaxCpuCores : CpuCores;
    public int EffectiveMaxGpu => MaxGpuUnits >= 0 ? MaxGpuUnits : GpuUnits;
    public int EffectiveMaxRam => MaxRamGb > 0 ? MaxRamGb : RamGb;
    public string LimitLabel => $"Limite {EffectiveMaxCpu} CPU · {EffectiveMaxGpu} GPU · {EffectiveMaxRam} GB";
    public string TrustLabel => $"Confiança {TrustScore:P0}";
    public string StatusLabel => Status switch { "online" => "Online", "offline" => "Offline", _ => Status };
    public string BehaviorLabel => Behavior switch
    {
        "authorized" => "Autorizado",
        "honest" => "Confiável",
        "malicious" => "Malicioso",
        _ => Behavior
    };
    public string RoleLabel => Kind == "core" ? "Núcleo cloud coordenador de blocos" : "Worker minerando jobs úteis";
    public string LoadLabel => $"Carga {Load:P0}";
    public string ThermalLabel => $"Até {MaximumTemperatureC:N0} °C · bateria mín. {MinimumBatteryPercent:N0}%";
    public string ProcessingLabel => ProcessingEnabled ? "Processamento permitido" : "Processamento pausado";
    public string ResourceLabel => ResourceMode switch
    {
        "silent" => "Silencioso",
        "maximum" => "Máximo",
        _ => "Equilibrado"
    };
}

public sealed class ComputeJobItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("campaign_id")] public string CampaignId { get; set; } = "";
    [JsonPropertyName("assigned_node_id")] public string AssignedNodeId { get; set; } = "";
    [JsonPropertyName("stage")] public string Stage { get; set; } = "";
    [JsonPropertyName("status")] public string Status { get; set; } = "";
    [JsonPropertyName("attempt")] public int Attempt { get; set; }
    [JsonPropertyName("job_class")] public string JobClass { get; set; } = "";
    public string StageLabel => Stage switch
    {
        "architecture" => "Arquitetura",
        "implementation" => "Implementação",
        "qa" => "Qualidade",
        "performance" => "Performance",
        "review" => "Revisão",
        _ => Stage
    };
    public string StatusLabel => Status switch
    {
        "pending" => "Pendente",
        "assigned" => "Distribuído",
        "completed" => "Concluído",
        "verified" => "Verificado",
        "rejected" => "Rejeitado",
        _ => Status.Replace("_", " ")
    };
}

public sealed class JobCheckpointResponse
{
    [JsonPropertyName("project_id")] public string ProjectId { get; set; } = "";
    [JsonPropertyName("job_id")] public string JobId { get; set; } = "";
    [JsonPropertyName("checkpoints")] public List<JobCheckpointItem> Checkpoints { get; set; } = [];
}

public sealed class JobCheckpointItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("campaign_id")] public string CampaignId { get; set; } = "";
    [JsonPropertyName("context_pack_id")] public string ContextPackId { get; set; } = "";
    [JsonPropertyName("job_id")] public string JobId { get; set; } = "";
    [JsonPropertyName("node_id")] public string NodeId { get; set; } = "";
    [JsonPropertyName("seq")] public int Sequence { get; set; }
    [JsonPropertyName("stage")] public string Stage { get; set; } = "";
    [JsonPropertyName("status")] public string Status { get; set; } = "";
    [JsonPropertyName("progress")] public double Progress { get; set; }
    [JsonPropertyName("message")] public string Message { get; set; } = "";
    [JsonPropertyName("artifact_hash")] public string ArtifactHash { get; set; } = "";
    [JsonPropertyName("created_at")] public string CreatedAt { get; set; } = "";
    [JsonPropertyName("updated_at")] public string UpdatedAt { get; set; } = "";
    public string ProgressLabel => $"{Progress:P0}";
    public string StatusLabel => Status switch
    {
        "claimed" => "Aceito",
        "running" => "Rodando",
        "verified" => "Verificado",
        "rejected" => "Rejeitado",
        _ => Status.Replace("_", " ")
    };
    public string SummaryLabel => string.IsNullOrWhiteSpace(Message)
        ? $"{Stage} · {StatusLabel} · {ProgressLabel}"
        : $"{Stage} · {StatusLabel} · {Message}";
    public string ShortJobId => Short(JobId);
    public string ShortNodeId => Short(NodeId);
    public string ShortArtifactHash => Short(ArtifactHash);
    public string TimeLabel => DateTimeOffset.TryParse(CreatedAt, out var value)
        ? value.ToLocalTime().ToString("dd/MM HH:mm:ss")
        : "";
    private static string Short(string value) =>
        string.IsNullOrWhiteSpace(value)
            ? ""
            : value.Length <= 12
                ? value
                : value[..12];
}

public sealed class JobResultItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("job_id")] public string JobId { get; set; } = "";
    [JsonPropertyName("node_id")] public string NodeId { get; set; } = "";
    [JsonPropertyName("status")] public string Status { get; set; } = "";
    [JsonPropertyName("output_hash")] public string OutputHash { get; set; } = "";
}

public sealed class VerificationItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("result_id")] public string ResultId { get; set; } = "";
    [JsonPropertyName("verifier_node_id")] public string VerifierNodeId { get; set; } = "";
    [JsonPropertyName("passed")] public bool Passed { get; set; }
    [JsonPropertyName("reproducible")] public bool Reproducible { get; set; }
    [JsonPropertyName("quality")] public double Quality { get; set; }
    [JsonPropertyName("novelty")] public double Novelty { get; set; }
    [JsonPropertyName("reasons")] public List<string> Reasons { get; set; } = [];
    public string StatusLabel => Passed ? "Aceito" : "Rejeitado";
    public string ScoreLabel => $"Qualidade {Quality:P0} · Novidade {Novelty:P0}";
    public string ReasonLabel => string.Join(" · ", Reasons);
}

public sealed class ActivityItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("type")] public string Type { get; set; } = "";
    [JsonPropertyName("created_at")] public string CreatedAt { get; set; } = "";
    [JsonPropertyName("summary")] public string Summary { get; set; } = "";
    public string TimeLabel => DateTimeOffset.TryParse(CreatedAt, out var value)
        ? value.ToLocalTime().ToString("dd/MM HH:mm:ss")
        : CreatedAt;
    public string TypeLabel => Type switch
    {
        "live.activated" => "SharedBrain ativado",
        "live.deactivated" => "SharedBrain desativado",
        "live.workspace_synced" => "Memória atualizada",
        "live.source_imported" => "Fonte autorizada anexada",
        "live.pairing_created" => "Pareamento preparado",
        "live.node_enrolled" => "Computador conectado",
        "live.network_enabled" => "Canal de jobs habilitado",
        "live.network_disabled" => "Canal de jobs pausado",
        "live.local_model_installed" => "Modelo local instalado",
        "live.local_model_started" => "Modelo local iniciado",
        "live.local_model_stopped" => "Modelo local pausado",
        "live.local_model_benchmarked" => "Benchmark local",
        "live.job_checkpoint_recorded" => "Checkpoint de job",
        "live.workspace_patch_proposed" => "Patch proposto",
        "live.workspace_patch_applied" => "Patch aplicado",
        "live.workspace_terminal_queued" => "Terminal em fila",
        "live.job_completed" => "Trabalho remoto verificado",
        _ => Type.Replace("live.", "").Replace("_", " ")
    };
}

public sealed class PairingInfo
{
    [JsonPropertyName("available")] public bool Available { get; set; }
    [JsonPropertyName("network_enabled")] public bool NetworkEnabled { get; set; }
    [JsonPropertyName("coordinator_urls")] public List<string> CoordinatorUrls { get; set; } = [];
}

public sealed class PairingCodeResponse
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("code")] public string Code { get; set; } = "";
    [JsonPropertyName("expires_at")] public string ExpiresAt { get; set; } = "";
    [JsonPropertyName("coordinator_urls")] public List<string> CoordinatorUrls { get; set; } = [];
    public string ExpiresLabel => DateTimeOffset.TryParse(ExpiresAt, out var value)
        ? $"Expira às {value.ToLocalTime():HH:mm}"
        : "";
}

public sealed class TraceImportResponse
{
    [JsonPropertyName("sessions")] public List<object> Sessions { get; set; } = [];
    [JsonPropertyName("turns")] public int Turns { get; set; }
    [JsonPropertyName("tasks")] public int Tasks { get; set; }
    [JsonPropertyName("data_objects")] public int DataObjects { get; set; }
    [JsonPropertyName("memory_units")] public int MemoryUnits { get; set; }
    public string SummaryLabel =>
        $"{Sessions.Count} sessão · {Turns} turnos · {MemoryUnits} memórias";
}

public sealed class SourceImportResponse
{
    [JsonPropertyName("source_name")] public string SourceName { get; set; } = "";
    [JsonPropertyName("media_type")] public string MediaType { get; set; } = "";
    [JsonPropertyName("extraction_status")] public string ExtractionStatus { get; set; } = "";
    [JsonPropertyName("extracted_text_chars")] public int ExtractedTextChars { get; set; }
    [JsonPropertyName("data_objects")] public int DataObjects { get; set; }
    [JsonPropertyName("memory_units")] public int MemoryUnits { get; set; }

    public string SummaryLabel => ExtractionStatus == "text-extracted"
        ? $"{SourceName} · {ExtractedTextChars:N0} chars · {MemoryUnits} memórias"
        : $"{SourceName} · {MediaType} · metadados · {MemoryUnits} memórias";
}

public sealed class WorkspaceFilesResponse
{
    [JsonPropertyName("project_id")] public string ProjectId { get; set; } = "";
    [JsonPropertyName("workspace_root")] public string WorkspaceRoot { get; set; } = "";
    [JsonPropertyName("files")] public List<WorkspaceFileItem> Files { get; set; } = [];
    [JsonPropertyName("count")] public int Count { get; set; }
    [JsonPropertyName("truncated")] public bool Truncated { get; set; }
    public string SummaryLabel => Truncated
        ? $"{Count:N0} arquivos indexados (lista truncada)"
        : $"{Count:N0} arquivos indexados";
}

public sealed class WorkspaceFileItem
{
    [JsonPropertyName("path")] public string Path { get; set; } = "";
    [JsonPropertyName("name")] public string Name { get; set; } = "";
    [JsonPropertyName("directory")] public string Directory { get; set; } = "";
    [JsonPropertyName("extension")] public string Extension { get; set; } = "";
    [JsonPropertyName("language")] public string Language { get; set; } = "";
    [JsonPropertyName("size_bytes")] public long SizeBytes { get; set; }
    [JsonPropertyName("updated_at")] public string UpdatedAt { get; set; } = "";
    [JsonPropertyName("editable")] public bool Editable { get; set; }
    public string DirectoryLabel => string.IsNullOrWhiteSpace(Directory) ? "raiz" : Directory;
    public string SizeLabel => FormatBytes(SizeBytes);
    public string MetaLabel => $"{Language} · {SizeLabel} · {DirectoryLabel}";
    private static string FormatBytes(long bytes) => bytes switch
    {
        >= 1024L * 1024L => $"{bytes / 1024d / 1024d:N1} MB",
        >= 1024L => $"{bytes / 1024d:N1} KB",
        _ => $"{bytes:N0} B"
    };
}

public sealed class WorkspaceFileReadResponse
{
    [JsonPropertyName("project_id")] public string ProjectId { get; set; } = "";
    [JsonPropertyName("path")] public string Path { get; set; } = "";
    [JsonPropertyName("name")] public string Name { get; set; } = "";
    [JsonPropertyName("language")] public string Language { get; set; } = "";
    [JsonPropertyName("content")] public string Content { get; set; } = "";
    [JsonPropertyName("content_hash")] public string ContentHash { get; set; } = "";
    [JsonPropertyName("visible_hash")] public string VisibleHash { get; set; } = "";
    [JsonPropertyName("redacted")] public bool Redacted { get; set; }
    [JsonPropertyName("can_edit")] public bool CanEdit { get; set; }
    [JsonPropertyName("size_bytes")] public long SizeBytes { get; set; }
    [JsonPropertyName("updated_at")] public string UpdatedAt { get; set; } = "";
    public string EditLabel => CanEdit ? "Editavel por proposta aprovada" : "Somente leitura/redigido";
}

public sealed class WorkspaceSearchResponse
{
    [JsonPropertyName("project_id")] public string ProjectId { get; set; } = "";
    [JsonPropertyName("query")] public string Query { get; set; } = "";
    [JsonPropertyName("results")] public List<WorkspaceSearchResult> Results { get; set; } = [];
    [JsonPropertyName("count")] public int Count { get; set; }
    [JsonPropertyName("truncated")] public bool Truncated { get; set; }
    public string SummaryLabel => Truncated
        ? $"{Count:N0} ocorrencias (truncado)"
        : $"{Count:N0} ocorrencias";
}

public sealed class WorkspaceSearchResult
{
    [JsonPropertyName("path")] public string Path { get; set; } = "";
    [JsonPropertyName("name")] public string Name { get; set; } = "";
    [JsonPropertyName("line")] public int Line { get; set; }
    [JsonPropertyName("preview")] public string Preview { get; set; } = "";
    public string LocationLabel => $"{Path}:{Line}";
}

public sealed class WorkspacePatchProposal
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("project_id")] public string ProjectId { get; set; } = "";
    [JsonPropertyName("path")] public string Path { get; set; } = "";
    [JsonPropertyName("language")] public string Language { get; set; } = "";
    [JsonPropertyName("original_hash")] public string OriginalHash { get; set; } = "";
    [JsonPropertyName("proposed_hash")] public string ProposedHash { get; set; } = "";
    [JsonPropertyName("proposed_content")] public string ProposedContent { get; set; } = "";
    [JsonPropertyName("diff")] public string Diff { get; set; } = "";
    [JsonPropertyName("status")] public string Status { get; set; } = "";
    [JsonPropertyName("can_apply")] public bool CanApply { get; set; }
    [JsonPropertyName("redacted_source")] public bool RedactedSource { get; set; }
    [JsonPropertyName("reason")] public string Reason { get; set; } = "";
    [JsonPropertyName("created_at")] public string CreatedAt { get; set; } = "";
    [JsonPropertyName("updated_at")] public string UpdatedAt { get; set; } = "";
    [JsonPropertyName("applied_at")] public string AppliedAt { get; set; } = "";
    public string StatusLabel => Status switch
    {
        "proposed" => CanApply ? "Pronto para aplicar" : "Precisa revisao manual",
        "applied" => "Aplicado",
        "stale" => "Desatualizado",
        _ => Status.Replace("_", " ")
    };
    public string ShortId => string.IsNullOrWhiteSpace(Id)
        ? ""
        : Id.Length <= 12 ? Id : Id[..12];
}

public sealed class WorkspaceTerminalSession
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("project_id")] public string ProjectId { get; set; } = "";
    [JsonPropertyName("agent")] public string Agent { get; set; } = "";
    [JsonPropertyName("title")] public string Title { get; set; } = "";
    [JsonPropertyName("command_summary")] public string CommandSummary { get; set; } = "";
    [JsonPropertyName("worktree")] public string Worktree { get; set; } = "";
    [JsonPropertyName("status")] public string Status { get; set; } = "";
    [JsonPropertyName("execution_mode")] public string ExecutionMode { get; set; } = "";
    [JsonPropertyName("markdown_context")] public string MarkdownContext { get; set; } = "";
    [JsonPropertyName("created_at")] public string CreatedAt { get; set; } = "";
    public string StatusLabel => Status switch
    {
        "queued_for_manual_execution" => "Fila manual",
        _ => Status.Replace("_", " ")
    };
}

public sealed class LiveTrace
{
    [JsonPropertyName("project_id")] public string ProjectId { get; set; } = "";
    [JsonPropertyName("engine")] public LiveTreeEngine Engine { get; set; } = new();
    [JsonPropertyName("nodes")] public List<LiveTreeNodeItem> Nodes { get; set; } = [];
    [JsonPropertyName("edges")] public List<LiveTreeEdgeItem> Edges { get; set; } = [];
    [JsonPropertyName("metrics")] public LiveTraceMetrics Metrics { get; set; } = new();
    public string SummaryLabel => $"{Metrics.Nodes} nós · {Metrics.Edges} conexões";
}

public sealed class LiveTreeEngine
{
    [JsonPropertyName("name")] public string Name { get; set; } = "SharedBrain UniBrain";
    [JsonPropertyName("mode")] public string Mode { get; set; } = "";
    [JsonPropertyName("sharedbrain_only")] public bool SharedBrainOnly { get; set; } = true;
    [JsonPropertyName("vendor")] public GraphReferenceInfo Vendor { get; set; } = new();
    public string ModeLabel => Mode switch
    {
        "unibrain-production" => "UniBrain de produção · renderer próprio",
        "native-fallback" => "UniBrain nativo",
        "vendored-runtime" => "UniBrain nativo com referência dev vendorizada",
        _ => Mode
    };
}

public sealed class GraphReferenceInfo
{
    [JsonPropertyName("available")] public bool Available { get; set; }
    [JsonPropertyName("mode")] public string Mode { get; set; } = "";
    [JsonPropertyName("path")] public string Path { get; set; } = "";
    [JsonPropertyName("origin")] public string Origin { get; set; } = "";
    [JsonPropertyName("commit")] public string Commit { get; set; } = "";
    [JsonPropertyName("license")] public string License { get; set; } = "";
    [JsonPropertyName("change_date")] public string ChangeDate { get; set; } = "";
    [JsonPropertyName("change_license")] public string ChangeLicense { get; set; } = "";
    [JsonPropertyName("sharedbrain_only")] public bool SharedBrainOnly { get; set; }
    public string StatusLabel => Available
        ? $"Referência dev {License} · produção usa UniBrain próprio"
        : "UniBrain nativo em produção";
}

public sealed class LiveTraceMetrics
{
    [JsonPropertyName("nodes")] public int Nodes { get; set; }
    [JsonPropertyName("edges")] public int Edges { get; set; }
    [JsonPropertyName("sources")] public int Sources { get; set; }
    [JsonPropertyName("sessions")] public int Sessions { get; set; }
    [JsonPropertyName("requests")] public int Requests { get; set; }
    [JsonPropertyName("contexts")] public int Contexts { get; set; }
    [JsonPropertyName("blocks")] public int Blocks { get; set; }
    [JsonPropertyName("jobs")] public int Jobs { get; set; }
    [JsonPropertyName("checkpoints")] public int Checkpoints { get; set; }
    [JsonPropertyName("compute_nodes")] public int ComputeNodes { get; set; }
}

public sealed class LiveTreeNodeItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("kind")] public string Kind { get; set; } = "";
    [JsonPropertyName("title")] public string Title { get; set; } = "";
    [JsonPropertyName("subtitle")] public string Subtitle { get; set; } = "";
    [JsonPropertyName("status")] public string Status { get; set; } = "";
    [JsonPropertyName("detail")] public string Detail { get; set; } = "";
    [JsonPropertyName("source_ref")] public string SourceRef { get; set; } = "";
    [JsonPropertyName("x")] public double X { get; set; }
    [JsonPropertyName("y")] public double Y { get; set; }
    [JsonPropertyName("width")] public double Width { get; set; } = 156;
    [JsonPropertyName("height")] public double Height { get; set; } = 64;
    public bool HasSourceRef => !string.IsNullOrWhiteSpace(SourceRef);
    public string KindLabel => Kind switch
    {
        "core" => "Núcleo",
        "runtime" => "Runtime",
        "source" => "Fonte",
        "capture_session" => "Sessão",
        "request" => "Requisição",
        "response" => "Resposta",
        "data_object" => "Dado",
        "memory" => "Memória",
        "context" => "Contexto",
        "task" => "Tarefa",
        "campaign" => "Campanha",
        "agent" => "Agente",
        "block" => "Bloco",
        "job" => "Job",
        "checkpoint" => "Checkpoint",
        "compute_node" => "Worker",
        "result" => "Resultado",
        "verification" => "Verificação",
        "receipt" => "Recibo",
        "reward_block" => "Bloco SBR",
        _ => Kind
    };
}

public sealed class LiveTreeEdgeItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("from")] public string From { get; set; } = "";
    [JsonPropertyName("to")] public string To { get; set; } = "";
    [JsonPropertyName("kind")] public string Kind { get; set; } = "";
    [JsonPropertyName("label")] public string Label { get; set; } = "";
    [JsonPropertyName("x1")] public double X1 { get; set; }
    [JsonPropertyName("y1")] public double Y1 { get; set; }
    [JsonPropertyName("x2")] public double X2 { get; set; }
    [JsonPropertyName("y2")] public double Y2 { get; set; }
}

public sealed class CampaignItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("objective")] public string Objective { get; set; } = "";
    [JsonPropertyName("status")] public string Status { get; set; } = "";
    [JsonPropertyName("checkpoint")] public string Checkpoint { get; set; } = "";
    [JsonPropertyName("convergence_score")] public double ConvergenceScore { get; set; }
    [JsonPropertyName("iteration")] public int Iteration { get; set; }
    [JsonPropertyName("max_iterations")] public int MaxIterations { get; set; }
    [JsonPropertyName("specialists")] public List<string> Specialists { get; set; } = [];
    [JsonPropertyName("deadline_at")] public string DeadlineAt { get; set; } = "";
    public bool AwaitingSatisfaction => Status == "awaiting_satisfaction";
    public string StatusLabel => Status switch
    {
        "ready" => "Pronta",
        "running" => "Em execução",
        "awaiting_satisfaction" => "Aguardando sua decisão",
        "delivered" => "Aceita",
        _ => Status.Replace("_", " ")
    };
    public string ScoreLabel => $"Convergência {ConvergenceScore:P0}";
    public string SpecialistsLabel => string.Join(" · ", Specialists.Select(Title));
    private static string Title(string value) => value switch
    {
        "architecture" => "Arquitetura",
        "implementation" => "Implementação",
        "ux" => "UX",
        "devops" => "DevOps",
        "qa" => "QA",
        "security" => "Segurança",
        "performance" => "Performance",
        "review" => "Revisão",
        _ => value
    };
}

public sealed class CampaignAgentItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("campaign_id")] public string CampaignId { get; set; } = "";
    [JsonPropertyName("specialty")] public string Specialty { get; set; } = "";
    [JsonPropertyName("role")] public string Role { get; set; } = "";
    [JsonPropertyName("status")] public string Status { get; set; } = "";
}

public sealed class WorkReceiptItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("campaign_id")] public string CampaignId { get; set; } = "";
    [JsonPropertyName("job_id")] public string JobId { get; set; } = "";
    [JsonPropertyName("node_id")] public string NodeId { get; set; } = "";
    [JsonPropertyName("status")] public string Status { get; set; } = "";
    [JsonPropertyName("quality")] public double Quality { get; set; }
    [JsonPropertyName("novelty")] public double Novelty { get; set; }
    [JsonPropertyName("useful_score")] public double UsefulScore { get; set; }
    [JsonPropertyName("reproducible")] public bool Reproducible { get; set; }
    [JsonPropertyName("verifier_node_ids")] public List<string> VerifierNodeIds { get; set; } = [];
    public string StatusLabel => Status == "accepted" ? "Aceito" : "Rejeitado";
    public string ScoreLabel => $"Útil {UsefulScore:P0} · qualidade {Quality:P0}";
    public string VerificationLabel => Reproducible
        ? $"{VerifierNodeIds.Count} verificador(es) reproduziram"
        : "Não reproduzível";
}

public sealed class RewardSnapshot
{
    [JsonPropertyName("policy")] public RewardPolicy Policy { get; set; } = new();
    [JsonPropertyName("blocks")] public List<RewardBlockItem> Blocks { get; set; } = [];
    [JsonPropertyName("allocations")] public List<RewardAllocationItem> Allocations { get; set; } = [];
    [JsonPropertyName("accounts")] public List<RewardAccountItem> Accounts { get; set; } = [];
    [JsonPropertyName("issued_supply")] public double IssuedSupply { get; set; }
    public string IssuedSupplyLabel => $"{IssuedSupply:N8} SBR";
}

public sealed class RewardPolicy
{
    [JsonPropertyName("asset")] public string Asset { get; set; } = "SBR";
    [JsonPropertyName("status")] public string Status { get; set; } = "";
    [JsonPropertyName("transferable")] public bool Transferable { get; set; }
    [JsonPropertyName("max_supply")] public double MaxSupply { get; set; }
    [JsonPropertyName("target_block_seconds")] public int TargetBlockSeconds { get; set; }
    [JsonPropertyName("real_token")] public RealTokenGate RealToken { get; set; } = new();
    public string MaxSupplyLabel => $"{MaxSupply:N0} máximo";
    public string StatusLabel => Status switch
    {
        "production-ledger-locked" => "Ledger de produção · transferências bloqueadas",
        _ => Status
    };
}

public sealed class RealTokenGate
{
    [JsonPropertyName("status")] public string Status { get; set; } = "";
    [JsonPropertyName("reason")] public string Reason { get; set; } = "";
}

public sealed class RewardBlockItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("height")] public long Height { get; set; }
    [JsonPropertyName("subsidy")] public double Subsidy { get; set; }
    [JsonPropertyName("useful_work_count")] public int UsefulWorkCount { get; set; }
    [JsonPropertyName("block_hash")] public string BlockHash { get; set; } = "";
    [JsonPropertyName("sealed_at")] public string SealedAt { get; set; } = "";
    public string HeightLabel => $"Bloco #{Height:N0}";
    public string SubsidyLabel => $"{Subsidy:N8} SBR";
    public string HashLabel => BlockHash.Length > 16 ? $"{BlockHash[..16]}…" : BlockHash;
}

public sealed class RewardAllocationItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("owner_id")] public string OwnerId { get; set; } = "";
    [JsonPropertyName("amount")] public double Amount { get; set; }
    [JsonPropertyName("role")] public string Role { get; set; } = "";
}

public sealed class RewardAccountItem
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("owner_id")] public string OwnerId { get; set; } = "";
    [JsonPropertyName("asset")] public string Asset { get; set; } = "";
    [JsonPropertyName("balance")] public double Balance { get; set; }
    [JsonPropertyName("transferable")] public bool Transferable { get; set; }
    public string BalanceLabel => $"{Balance:N8} {Asset}";
    public string TransferLabel => Transferable ? "Transferível" : "Transferência bloqueada";
}

public sealed class UniBrainGraphSnapshot
{
    [JsonPropertyName("project_id")] public string ProjectId { get; set; } = "";
    [JsonPropertyName("nodes")] public List<LiveTreeNodeItem> Nodes { get; set; } = [];
    [JsonPropertyName("edges")] public List<LiveTreeEdgeItem> Edges { get; set; } = [];
    [JsonPropertyName("layout")] public string Layout { get; set; } = "neural-force";
    [JsonPropertyName("status")] public string Status { get; set; } = "ready";
}

public sealed class UniBrainTerminalSession
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("terminal_id")] public string TerminalId { get; set; } = "";
    [JsonPropertyName("agent")] public string Agent { get; set; } = "";
    [JsonPropertyName("markdown_context")] public string MarkdownContext { get; set; } = "";
    [JsonPropertyName("worktree")] public string Worktree { get; set; } = "";
    [JsonPropertyName("status")] public string Status { get; set; } = "";
}

public sealed class SbrLedgerSnapshot
{
    [JsonPropertyName("issued_supply")] public double IssuedSupply { get; set; }
    [JsonPropertyName("useful_blocks")] public int UsefulBlocks { get; set; }
    [JsonPropertyName("transferability_gate")] public string TransferabilityGate { get; set; } = "locked";
}

public sealed class TelemetrySummary
{
    [JsonPropertyName("event_count")] public int EventCount { get; set; }
    [JsonPropertyName("content_collected")] public bool ContentCollected { get; set; }
    [JsonPropertyName("file_names_collected")] public bool FileNamesCollected { get; set; }
    [JsonPropertyName("memory_collected")] public bool MemoryCollected { get; set; }
}

public sealed class LiveHealth
{
    [JsonPropertyName("ok")] public bool Ok { get; set; }
    [JsonPropertyName("active")] public bool Active { get; set; }
    [JsonPropertyName("synthetic_only")] public bool SyntheticOnly { get; set; }
    [JsonPropertyName("network_enabled")] public bool NetworkEnabled { get; set; }
}
