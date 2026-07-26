using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Runtime.CompilerServices;
using SharedBrainDesktop.Models;
using SharedBrainDesktop.Services;

namespace SharedBrainDesktop.ViewModels;

public sealed class WorkspaceViewModel : INotifyPropertyChanged
{
    private readonly LiveApiService _api;
    private LiveProfile _profile = new();
    private LiveMetrics _metrics = new();
    private PairingInfo _pairing = new();
    private RewardSnapshot _rewards = new();
    private TelemetrySummary _telemetry = new();
    private LiveTrace _trace = new();
    private bool _isBusy;
    private bool _isConnected;
    private bool _isWorkerConnected;
    private bool _initialized;
    private bool _hasCompletedInitialLoad;
    private bool _isQuietRefreshing;
    private string _statusMessage = "Carregando SharedBrain…";
    private string? _errorMessage;
    private string _pairingCode = "";
    private string _pairingExpiresLabel = "";
    private string _pairingCoordinatorUrl = "";
    private bool _isChatBusy;
    private string _chatInput = "";
    private string _chatSessionId = "";
    private ChatEngineStatus _chatEngine = new();
    private string _chatProvider = "moe-router";
    private string _chatModel = "";
    private string _chatBaseUrl = "";
    private string _chatApiKeyEnv = "OPENAI_API_KEY";
    private string _chatStatusLabel = "Conecte um modelo em Modelos para começar o Chat do SharedBrain.";
    private string _chatContextLabel = "ContextPack será preparado antes de responder.";
    private string _chatCampaignLabel = "Cada resposta gera uma campanha UniBrain.";
    private LocalModelCatalogResponse _localModelCatalog = new();
    private CloudModelCatalogResponse _cloudModelCatalog = new();
    private string _selectedCloudProvider = "qwen";
    private string _cloudModel = "";
    private string _cloudBaseUrl = "";
    private string _cloudModelStatusLabel = "Conecte Qwen, GLM ou DeepSeek com BYOK protegido por DPAPI.";
    private string _moeStatusLabel = "MOE Auto escolhe o melhor modelo para chat, IDE e raciocinio.";
    private string _localModelStatusLabel = "Escolha um modelo local para rodar sem chave/API externa.";
    private string _workspaceStatusLabel = "Ative o SharedBrain para abrir a bancada do projeto.";
    private string _workspaceRootLabel = "";
    private string _workspaceSearchQuery = "";
    private string _selectedWorkspacePath = "";
    private string _workspaceFileContent = "";
    private string _workspaceProposedContent = "";
    private string _workspaceDiff = "";
    private string _workspacePatchReason = "Proposta criada pela bancada Workspace.";
    private WorkspacePatchProposal? _selectedWorkspacePatchProposal;

    public WorkspaceViewModel(LiveApiService api) => _api = api;

    public LiveProfile Profile { get => _profile; private set => Set(ref _profile, value); }
    public LiveMetrics Metrics { get => _metrics; private set => Set(ref _metrics, value); }
    public PairingInfo Pairing { get => _pairing; private set => Set(ref _pairing, value); }
    public RewardSnapshot Rewards { get => _rewards; private set => Set(ref _rewards, value); }
    public TelemetrySummary Telemetry { get => _telemetry; private set => Set(ref _telemetry, value); }
    public LiveTrace Trace { get => _trace; private set => Set(ref _trace, value); }
    public ObservableCollection<DataSourceItem> Sources { get; } = [];
    public ObservableCollection<MemoryUnitItem> MemoryUnits { get; } = [];
    public ObservableCollection<ContextPackItem> ContextPacks { get; } = [];
    public ObservableCollection<ComputeNodeItem> ComputeNodes { get; } = [];
    public ObservableCollection<ComputeJobItem> Jobs { get; } = [];
    public ObservableCollection<VerificationItem> Verifications { get; } = [];
    public ObservableCollection<CampaignItem> Campaigns { get; } = [];
    public ObservableCollection<CampaignAgentItem> CampaignAgents { get; } = [];
    public ObservableCollection<WorkReceiptItem> WorkReceipts { get; } = [];
    public ObservableCollection<RewardBlockItem> RewardBlocks { get; } = [];
    public ObservableCollection<RewardAccountItem> RewardAccounts { get; } = [];
    public ObservableCollection<ActivityItem> Activity { get; } = [];
    public ObservableCollection<ChatMessageItem> ChatMessages { get; } = [];
    public ObservableCollection<LocalModelItem> LocalModels { get; } = [];
    public ObservableCollection<LocalModelRuntimeItem> LocalModelRuntimes { get; } = [];
    public ObservableCollection<CloudModelProviderItem> CloudModelProviders { get; } = [];
    public ObservableCollection<LiveTreeNodeItem> LiveTreeNodes { get; } = [];
    public ObservableCollection<LiveTreeEdgeItem> LiveTreeEdges { get; } = [];
    public ObservableCollection<JobCheckpointItem> JobCheckpoints { get; } = [];
    public ObservableCollection<WorkspaceFileItem> WorkspaceFiles { get; } = [];
    public ObservableCollection<WorkspaceSearchResult> WorkspaceSearchResults { get; } = [];
    public ObservableCollection<WorkspacePatchProposal> WorkspacePatchProposals { get; } = [];

    public bool IsBusy { get => _isBusy; private set => Set(ref _isBusy, value); }
    public bool IsChatBusy
    {
        get => _isChatBusy;
        private set
        {
            if (Set(ref _isChatBusy, value))
            {
                OnPropertyChanged(nameof(CanUseChat));
                OnPropertyChanged(nameof(CanSendChat));
            }
        }
    }
    public bool IsConnected { get => _isConnected; private set => Set(ref _isConnected, value); }
    public bool IsWorkerConnected
    {
        get => _isWorkerConnected;
        private set
        {
            if (Set(ref _isWorkerConnected, value))
            {
                NotifyDerivedProperties();
            }
        }
    }
    public bool IsInitializing => !_hasCompletedInitialLoad;
    public bool IsActivated => Profile.Active;
    public bool IsNotActivated => !Profile.Active;
    public bool CanUseChat => IsActivated && !IsChatBusy && ChatEngine.Connected;
    public bool CanSendChat => CanUseChat && !string.IsNullOrWhiteSpace(ChatInput);
    public bool HasChatMessages => ChatMessages.Count > 0;
    public bool IsChatEmpty => ChatMessages.Count == 0;
    public bool CanShowSetupChoices => !IsInitializing && !IsActivated && !IsWorkerConnected;
    public bool ShowSetupChoices => CanShowSetupChoices;
    public bool HasData => Metrics.MemoryUnits > 0;
    public bool HasPairingCode => !string.IsNullOrWhiteSpace(PairingCode);
    public string StatusMessage { get => _statusMessage; private set => Set(ref _statusMessage, value); }
    public string? ErrorMessage
    {
        get => _errorMessage;
        private set
        {
            if (Set(ref _errorMessage, value)) OnPropertyChanged(nameof(HasError));
        }
    }
    public bool HasError => !string.IsNullOrWhiteSpace(ErrorMessage);
    public string ChatInput
    {
        get => _chatInput;
        set
        {
            if (Set(ref _chatInput, value))
                OnPropertyChanged(nameof(CanSendChat));
        }
    }
    public string ChatStatusLabel { get => _chatStatusLabel; private set => Set(ref _chatStatusLabel, value); }
    public string ChatContextLabel { get => _chatContextLabel; private set => Set(ref _chatContextLabel, value); }
    public string ChatCampaignLabel { get => _chatCampaignLabel; private set => Set(ref _chatCampaignLabel, value); }
    public string WorkspaceStatusLabel { get => _workspaceStatusLabel; private set => Set(ref _workspaceStatusLabel, value); }
    public string WorkspaceRootLabel { get => _workspaceRootLabel; private set => Set(ref _workspaceRootLabel, value); }
    public string WorkspaceSearchQuery { get => _workspaceSearchQuery; set => Set(ref _workspaceSearchQuery, value); }
    public string SelectedWorkspacePath
    {
        get => _selectedWorkspacePath;
        private set
        {
            if (Set(ref _selectedWorkspacePath, value))
            {
                OnPropertyChanged(nameof(HasWorkspaceFile));
                OnPropertyChanged(nameof(CanPreviewWorkspaceDiff));
            }
        }
    }
    public string WorkspaceFileContent
    {
        get => _workspaceFileContent;
        private set
        {
            if (Set(ref _workspaceFileContent, value))
            {
                OnPropertyChanged(nameof(HasWorkspaceFile));
            }
        }
    }
    public string WorkspaceProposedContent
    {
        get => _workspaceProposedContent;
        set
        {
            if (Set(ref _workspaceProposedContent, value))
                OnPropertyChanged(nameof(CanPreviewWorkspaceDiff));
        }
    }
    public string WorkspaceDiff { get => _workspaceDiff; private set => Set(ref _workspaceDiff, value); }
    public string WorkspacePatchReason { get => _workspacePatchReason; set => Set(ref _workspacePatchReason, value); }
    public WorkspacePatchProposal? SelectedWorkspacePatchProposal
    {
        get => _selectedWorkspacePatchProposal;
        set
        {
            if (Set(ref _selectedWorkspacePatchProposal, value))
            {
                OnPropertyChanged(nameof(CanApplyWorkspacePatch));
                OnPropertyChanged(nameof(SelectedWorkspacePatchLabel));
            }
        }
    }
    public bool HasWorkspaceFile => !string.IsNullOrWhiteSpace(SelectedWorkspacePath);
    public bool CanPreviewWorkspaceDiff =>
        IsActivated &&
        HasWorkspaceFile &&
        !string.IsNullOrWhiteSpace(WorkspaceProposedContent) &&
        WorkspaceProposedContent != WorkspaceFileContent;
    public bool CanApplyWorkspacePatch => SelectedWorkspacePatchProposal?.CanApply == true;
    public string SelectedWorkspacePatchLabel => SelectedWorkspacePatchProposal is null
        ? "Nenhum patch selecionado"
        : $"{SelectedWorkspacePatchProposal.ShortId} · {SelectedWorkspacePatchProposal.StatusLabel}";
    public LocalModelCatalogResponse LocalModelCatalog
    {
        get => _localModelCatalog;
        private set
        {
            if (Set(ref _localModelCatalog, value))
            {
                OnPropertyChanged(nameof(LocalModelHostLabel));
                OnPropertyChanged(nameof(LocalModelGpuLabel));
                OnPropertyChanged(nameof(RecommendedLocalModelLabel));
            }
        }
    }
    public string LocalModelStatusLabel { get => _localModelStatusLabel; private set => Set(ref _localModelStatusLabel, value); }
    public CloudModelCatalogResponse CloudModelCatalog
    {
        get => _cloudModelCatalog;
        private set
        {
            if (Set(ref _cloudModelCatalog, value))
            {
                OnPropertyChanged(nameof(CloudModelSummaryLabel));
            }
        }
    }
    public string SelectedCloudProvider
    {
        get => _selectedCloudProvider;
        set
        {
            if (Set(ref _selectedCloudProvider, value))
                SelectCloudProviderDefaults(value);
        }
    }
    public string CloudModel { get => _cloudModel; set => Set(ref _cloudModel, value); }
    public string CloudBaseUrl { get => _cloudBaseUrl; set => Set(ref _cloudBaseUrl, value); }
    public string CloudModelStatusLabel { get => _cloudModelStatusLabel; private set => Set(ref _cloudModelStatusLabel, value); }
    public string MoeStatusLabel { get => _moeStatusLabel; private set => Set(ref _moeStatusLabel, value); }
    public string CloudModelSummaryLabel => CloudModelCatalog.Providers.Count == 0
        ? "Catálogo cloud ainda não carregado."
        : $"{CloudModelCatalog.Providers.Count} provedores · repo amplo redigido · BYOK protegido";
    public string LocalModelHostLabel => string.IsNullOrWhiteSpace(LocalModelCatalog.Host.CpuModel)
        ? "Analisando este PC..."
        : $"{LocalModelCatalog.Host.HostLabel} · {LocalModelCatalog.Host.CpuModel}";
    public string LocalModelGpuLabel => LocalModelCatalog.Host.GpuLabelText;
    public string RecommendedLocalModelLabel => string.IsNullOrWhiteSpace(LocalModelCatalog.Recommended.DisplayName)
        ? "Recomendação será calculada pelo SharedBrain."
        : $"{LocalModelCatalog.Recommended.DisplayName}: {LocalModelCatalog.Recommended.MiningLabel}";
    public ChatEngineStatus ChatEngine
    {
        get => _chatEngine;
        private set
        {
            if (Set(ref _chatEngine, value))
            {
                OnPropertyChanged(nameof(CanUseChat));
                OnPropertyChanged(nameof(CanSendChat));
                OnPropertyChanged(nameof(ChatEngineLabel));
                OnPropertyChanged(nameof(ChatUnavailableLabel));
                OnPropertyChanged(nameof(ChatComposerModeLabel));
                OnPropertyChanged(nameof(ChatEmptyHeadline));
                OnPropertyChanged(nameof(ChatEmptySubtitle));
            }
        }
    }
    public string ChatProvider { get => _chatProvider; set => Set(ref _chatProvider, value); }
    public string ChatModel { get => _chatModel; set => Set(ref _chatModel, value); }
    public string ChatBaseUrl { get => _chatBaseUrl; set => Set(ref _chatBaseUrl, value); }
    public string ChatApiKeyEnv { get => _chatApiKeyEnv; set => Set(ref _chatApiKeyEnv, value); }
    public string ChatEngineLabel => ChatEngine.StatusLabel;
    public string ChatUnavailableLabel => ChatUnavailable();
    public string ChatComposerModeLabel => ChatEngine.Connected ? "Médio" : "Modelo";
    public string ChatEmptyHeadline => ChatEngine.Connected
        ? "Tudo pronto? Então vamos lá."
        : "Conecte seu modelo e vamos lá.";
    public string ChatEmptySubtitle => ChatEngine.Connected
        ? "Pergunte ao SharedBrain. Ele compila o ContextPack, responde com o seu modelo e registra a trilha no UniBrain."
        : "O Chat não chama nenhum provedor por padrão. Escolha seu modelo em Modelos para começar com segurança.";
    public string ConnectionLabel => IsInitializing
        ? "Carregando"
        : IsWorkerConnected || IsActivated
            ? "Conectado ao núcleo cloud"
            : !IsConnected
                ? "Worker local iniciando"
                : "Pronto para ativar";
    public string CoreHeadline => IsWorkerConnected
        ? "Este PC está minerando jobs úteis."
        : IsActivated
        ? "SharedBrain ativo neste PC."
        : "Ative o SharedBrain neste PC.";
    public string CoreDescription => IsWorkerConnected
        ? "A nuvem solicita blocos compatíveis e este worker devolve recibos auditáveis dentro dos limites que você definiu."
        : IsActivated
        ? "O workspace inventory fica local. O núcleo cloud coordena jobs úteis; este PC executa, verifica e registra o resultado."
        : "Você autoriza o workspace deste PC, reaproveita contexto e permite processamento útil controlado. Segredos, cookies e chaves ficam fora.";
    public string WorkerConnectionLabel => string.IsNullOrWhiteSpace(App.Runtime.NodeCoordinatorUrl)
        ? "Conectado ao núcleo cloud autorizado."
        : $"Conectado ao núcleo cloud em {App.Runtime.NodeCoordinatorUrl}.";
    public string WorkspaceLabel => string.IsNullOrWhiteSpace(Profile.WorkspaceRoot)
        ? App.Runtime.WorkspaceRoot
        : Profile.WorkspaceRoot;
    public string PrimaryNodeName => ComputeNodes.FirstOrDefault(node => node.Kind != "core")?.Name
        ?? Environment.MachineName;
    public string NodeCountLabel => Metrics.OnlineNodes == 1
        ? "1 worker ativo"
        : $"{Metrics.OnlineNodes} workers ativos";
    public string ActivationActionLabel => IsActivated || IsWorkerConnected
        ? "Pausar worker"
        : "Ativar SharedBrain neste PC";
    public string CloudFlowLabel => IsActivated || IsWorkerConnected
        ? "Núcleo cloud → bloco útil → este PC → recibo verificado"
        : "Ao ativar: contexto local + jobs úteis sob seus limites";
    public string ContextReuseLabel => Metrics.TokenSavings > 0
        ? $"{Metrics.TokenSavingsLabel} tokens evitados"
        : "Contexto pronto para reaproveitar";
    public string JobsAcceptedLabel => Metrics.AcceptedReceipts == 1
        ? "1 job aceito"
        : $"{Metrics.AcceptedReceipts} jobs aceitos";
    public string AvoidedTimeCostLabel => Metrics.SavingsRatio > 0
        ? $"{Metrics.SavingsPercent} menos repetição"
        : "Economia medida a cada ContextPack";
    public string PrivacyProtectedLabel => "Dados brutos e segredos ficam neste PC";
    public string SbrGateLabel => Rewards.Policy.Transferable
        ? "SBR transferível"
        : "SBR emitido em ledger; transferência bloqueada";
    public string SavingsHeadline => Metrics.TokenSavings > 0
        ? $"{Metrics.TokenSavings:N0} tokens poupados por contexto"
        : "Economia será medida após a primeira sincronização";
    public string NetworkActionLabel => "Núcleo cloud conectado";
    public string CampaignCountLabel => Metrics.ActiveCampaigns == 1
        ? "1 campanha ativa"
        : $"{Metrics.ActiveCampaigns} campanhas ativas";
    public string ReceiptCountLabel =>
        $"{Metrics.AcceptedReceipts} recibos aceitos · {Metrics.RejectedReceipts} rejeitados";
    public string LiveTreeHeadline => Trace.Metrics.Nodes > 0
        ? $"{Trace.Metrics.Nodes} nós vivos · {Trace.Metrics.Blocks} blocos · {Trace.Metrics.Jobs} jobs"
        : "O UniBrain aparece quando o SharedBrain receber contexto, tarefas ou compute.";
    public string LiveTreeRuntimeLabel => Trace.Engine.ModeLabel;
    public string LiveTreeVendorLabel => Trace.Engine.Vendor.StatusLabel;
    public string PairingCode
    {
        get => _pairingCode;
        private set
        {
            if (Set(ref _pairingCode, value)) OnPropertyChanged(nameof(HasPairingCode));
        }
    }
    public string PairingExpiresLabel
    {
        get => _pairingExpiresLabel;
        private set => Set(ref _pairingExpiresLabel, value);
    }
    public string PairingCoordinatorUrl
    {
        get => _pairingCoordinatorUrl;
        private set => Set(ref _pairingCoordinatorUrl, value);
    }
    public async Task InitializeAsync()
    {
        if (_initialized) return;
        _initialized = true;
        try
        {
            await RefreshAsync();
            if (!IsActivated)
            {
                IsWorkerConnected = await _api.TryResumeNodeConnectionAsync();
                if (IsWorkerConnected)
                {
                    StatusMessage = "Conexão com o núcleo cloud restaurada.";
                }
            }
        }
        finally
        {
            _hasCompletedInitialLoad = true;
            NotifyDerivedProperties();
        }
    }

    public async Task RefreshAsync()
    {
        await ExecuteAsync(async () =>
        {
            StatusMessage = "Lendo memória, blocos e recibos…";
            var overview = await _api.GetOverviewAsync();
            ApplyOverview(overview);
            IsConnected = true;
            OnPropertyChanged(nameof(ConnectionLabel));
            StatusMessage = IsActivated
                ? "Worker conectado ao núcleo cloud."
                : "SharedBrain pronto para ativar.";
        });
    }

    public async Task RefreshLiveStateAsync()
    {
        if (IsBusy || _isQuietRefreshing) return;
        _isQuietRefreshing = true;
        try
        {
            var overview = await _api.GetOverviewAsync();
            ApplyOverview(overview);
            IsConnected = true;
            ErrorMessage = null;
            OnPropertyChanged(nameof(ConnectionLabel));
        }
        catch
        {
            IsConnected = false;
            OnPropertyChanged(nameof(ConnectionLabel));
        }
        finally
        {
            _isQuietRefreshing = false;
        }
    }

    public async Task ActivateAsync()
    {
        await ExecuteAsync(async () =>
        {
            StatusMessage = "Ativando SharedBrain neste PC…";
            await _api.ActivateAsync();
        });
        if (!HasError) await RefreshAsync();
    }

    public async Task ConnectToCoreAsync(
        string coordinatorUrl,
        string pairingCode,
        string workspace,
        string nodeName)
    {
        await ExecuteAsync(async () =>
        {
            StatusMessage = "Conectando este worker ao núcleo cloud…";
            await _api.ConnectToCoreAsync(
                coordinatorUrl,
                pairingCode,
                workspace,
                nodeName);
            IsWorkerConnected = true;
            StatusMessage = "Este computador agora minera jobs úteis pelo núcleo cloud.";
        });
    }

    public void StopNodeConnection()
    {
        _api.StopNodeAgent();
        IsWorkerConnected = false;
        StatusMessage = "Mineração de jobs pausada.";
    }

    public async Task SyncAsync()
    {
        if (!IsActivated) return;
        await ExecuteAsync(async () =>
        {
            StatusMessage = "Atualizando o contexto do workspace…";
            await _api.SyncAsync();
        });
        if (!HasError) await RefreshAsync();
    }

    public void StartNewChat()
    {
        _chatSessionId = "";
        ChatMessages.Clear();
        ChatContextLabel = "ContextPack será preparado antes de responder.";
        ChatCampaignLabel = "Cada resposta gera uma campanha UniBrain.";
        ChatStatusLabel = ChatEngine.Connected
            ? "Novo chat pronto. Pergunte alguma coisa."
            : "Conecte um modelo em Modelos para começar.";
        NotifyChatMessageState();
    }

    public void SetChatPrompt(string prompt)
    {
        ChatInput = prompt;
        ChatStatusLabel = ChatEngine.Connected
            ? "Prompt pronto. Revise e envie quando quiser."
            : "Prompt pronto. Conecte um modelo em Modelos para enviar.";
    }

    public async Task RefreshChatEngineStatusAsync()
    {
        await ExecuteChatAsync(async () =>
        {
            ChatEngine = await _api.GetChatStatusAsync();
            ChatProvider = ChatEngine.Provider == "none"
                ? "moe-router"
                : ChatEngine.Provider;
            ChatModel = ChatEngine.Model;
            ChatBaseUrl = ChatEngine.BaseUrl;
            ChatApiKeyEnv = string.IsNullOrWhiteSpace(ChatEngine.ApiKeyEnv)
                ? "OPENAI_API_KEY"
                : ChatEngine.ApiKeyEnv;
            ChatStatusLabel = ChatEngine.Connected
                ? $"Modelo conectado: {ChatEngine.StatusLabel}."
                : "Nenhum modelo conectado. Abra Modelos para escolher o motor do Chat.";
        });
    }

    public async Task ConfigureChatEngineAsync(string transientApiKey)
    {
        await ExecuteChatAsync(async () =>
        {
            ChatStatusLabel = "Conectando modelo escolhido…";
            ChatEngine = await _api.ConfigureChatAsync(
                ChatProvider,
                ChatModel,
                ChatBaseUrl,
                ChatApiKeyEnv,
                transientApiKey);
            ChatStatusLabel = ChatEngine.Connected
                ? $"Modelo conectado: {ChatEngine.StatusLabel}."
                : "Configuração salva sem segredo persistido. Informe uma chave transitória ou variável de ambiente para conectar.";
        });
    }

    public async Task LoadLocalModelsAsync()
    {
        await ExecuteChatAsync(RefreshLocalModelsCoreAsync);
    }

    public async Task LoadCloudModelsAsync()
    {
        await ExecuteChatAsync(RefreshCloudModelsCoreAsync);
    }

    public async Task ConfigureCloudModelAsync(string apiKey)
    {
        if (string.IsNullOrWhiteSpace(SelectedCloudProvider)) return;
        await ExecuteChatAsync(async () =>
        {
            CloudModelStatusLabel = "Protegendo chave localmente e conectando provedor cloud...";
            var selected = CloudModelProviders.FirstOrDefault(provider => provider.Id == SelectedCloudProvider);
            var model = string.IsNullOrWhiteSpace(CloudModel)
                ? selected?.ModelLabel ?? ""
                : CloudModel.Trim();
            var baseUrl = string.IsNullOrWhiteSpace(CloudBaseUrl)
                ? selected?.BaseUrl ?? selected?.DefaultBaseUrl ?? ""
                : CloudBaseUrl.Trim();
            var result = await _api.ConfigureCloudModelAsync(
                SelectedCloudProvider,
                model,
                baseUrl,
                apiKey,
                activateMoe: true);
            CloudModelCatalog = new CloudModelCatalogResponse
            {
                ProjectId = result.Status.ProjectId,
                Providers = result.Status.Providers,
                Accounts = result.Status.Configured,
                Policy = result.Status.Policy
            };
            Replace(CloudModelProviders, result.Status.Providers);
            ChatEngine = result.Status.Chat;
            ChatProvider = ChatEngine.Provider;
            ChatModel = ChatEngine.Model;
            ChatBaseUrl = ChatEngine.BaseUrl;
            ChatApiKeyEnv = ChatEngine.ApiKeyEnv;
            CloudModelStatusLabel = $"{result.Account.SummaryLabel} conectado. Chave protegida por DPAPI.";
            MoeStatusLabel = "MOE Auto ativo: o Chat escolhe cloud/local conforme tarefa, custo e privacidade.";
        });
    }

    public async Task ActivateMoeRouterAsync()
    {
        await ExecuteChatAsync(async () =>
        {
            ChatEngine = await _api.ActivateMoeRouterAsync();
            ChatProvider = ChatEngine.Provider;
            ChatModel = ChatEngine.Model;
            ChatStatusLabel = ChatEngine.Connected
                ? "MOE Auto ativo no Chat."
                : "MOE Auto ativado; conecte ao menos um provedor cloud ou modelo local.";
            MoeStatusLabel = ChatStatusLabel;
        });
    }

    public async Task PreviewMoeRouteAsync()
    {
        await ExecuteChatAsync(async () =>
        {
            var sample = string.IsNullOrWhiteSpace(ChatInput)
                ? "Analise o workspace inteiro como IDE e proponha o próximo passo."
                : ChatInput;
            var preview = await _api.PreviewMoeRouteAsync(sample);
            MoeStatusLabel = $"{preview.RoutePlan.SummaryLabel}. {preview.RoutePlan.Reason}";
        });
    }

    public async Task InstallLocalModelAsync(string modelId)
    {
        if (string.IsNullOrWhiteSpace(modelId)) return;
        await ExecuteChatAsync(async () =>
        {
            LocalModelStatusLabel = "Instalando modelo local e preparando o Chat…";
            var selected = LocalModels.FirstOrDefault(model => model.Id == modelId);
            var contextTokens = selected?.ContextRecommendedTokens ?? 0;
            var result = await _api.InstallLocalModelAsync(modelId, contextTokens);
            if (result.Chat is not null)
            {
                ChatEngine = result.Chat;
                ChatProvider = result.Chat.Provider;
                ChatModel = result.Chat.Model;
                ChatBaseUrl = string.IsNullOrWhiteSpace(result.Chat.Endpoint)
                    ? result.Chat.BaseUrl
                    : result.Chat.Endpoint;
                ChatApiKeyEnv = "";
            }
            LocalModelStatusLabel = result.StatusLabel;
            ChatStatusLabel = result.Chat?.Connected == true
                ? $"Modelo local conectado: {result.Chat.StatusLabel}."
                : result.StatusLabel;
            await RefreshLocalModelsCoreAsync();
        });
    }

    public async Task BenchmarkLocalModelAsync(string modelId)
    {
        if (string.IsNullOrWhiteSpace(modelId)) return;
        await ExecuteChatAsync(async () =>
        {
            var selected = LocalModels.FirstOrDefault(model => model.Id == modelId);
            LocalModelStatusLabel = "Medindo velocidade local do modelo…";
            var benchmark = await _api.BenchmarkLocalModelAsync(
                modelId,
                selected?.ContextRecommendedTokens ?? 0);
            LocalModelStatusLabel = $"Benchmark concluído: {benchmark.SummaryLabel}.";
        });
    }

    private async Task RefreshLocalModelsCoreAsync()
    {
        LocalModelStatusLabel = "Analisando CPU, RAM, GPU e modelos compatíveis…";
        LocalModelCatalog = await _api.GetLocalModelCatalogAsync();
        Replace(
            LocalModels,
            LocalModelCatalog.Models
                .OrderByDescending(model => model.IsRecommended)
                .ThenBy(model => model.FitStatus == "blocked")
                .ThenBy(model => model.Category)
                .ThenBy(model => model.DisplayName));
        Replace(
            LocalModelRuntimes,
            LocalModelCatalog.Runtimes
                .OrderByDescending(runtime => runtime.Recommended)
                .ThenBy(runtime => runtime.Name));
        LocalModelStatusLabel = string.IsNullOrWhiteSpace(LocalModelCatalog.Recommended.DisplayName)
            ? "Catálogo local carregado."
            : $"Recomendado para este PC: {LocalModelCatalog.Recommended.DisplayName}.";
    }

    private async Task RefreshCloudModelsCoreAsync()
    {
        CloudModelStatusLabel = "Carregando provedores cloud OpenAI-compatible...";
        CloudModelCatalog = await _api.GetCloudModelCatalogAsync();
        Replace(
            CloudModelProviders,
            CloudModelCatalog.Providers
                .OrderByDescending(provider => provider.Configured)
                .ThenBy(provider => provider.Id));
        if (CloudModelProviders.Count > 0)
        {
            var preferred = CloudModelProviders.FirstOrDefault(provider => provider.Configured)
                ?? CloudModelProviders.FirstOrDefault(provider => provider.Id == SelectedCloudProvider)
                ?? CloudModelProviders[0];
            _selectedCloudProvider = preferred.Id;
            OnPropertyChanged(nameof(SelectedCloudProvider));
            SelectCloudProviderDefaults(preferred.Id);
        }
        CloudModelStatusLabel = CloudModelProviders.Any(provider => provider.Configured)
            ? "Cloud conectado. MOE Auto pode rotear Qwen, GLM, DeepSeek ou local."
            : "Escolha um provedor e conecte sua chave BYOK. Segredo não entra no state.";
        MoeStatusLabel = CloudModelCatalog.Policy.Enabled
            ? $"MOE Auto pronto · {CloudModelCatalog.Policy.PrivacyMode} · até {CloudModelCatalog.Policy.MaxFilesPerExport} arquivos por RepoContextPack"
            : "MOE Auto desativado.";
    }

    private void SelectCloudProviderDefaults(string providerId)
    {
        var provider = CloudModelProviders.FirstOrDefault(item => item.Id == providerId);
        if (provider is null) return;
        CloudModel = string.IsNullOrWhiteSpace(provider.SelectedModel)
            ? provider.DefaultModel
            : provider.SelectedModel;
        CloudBaseUrl = string.IsNullOrWhiteSpace(provider.BaseUrl)
            ? provider.DefaultBaseUrl
            : provider.BaseUrl;
        ChatApiKeyEnv = string.IsNullOrWhiteSpace(provider.ApiKeyEnv)
            ? ChatApiKeyEnv
            : provider.ApiKeyEnv;
        CloudModelStatusLabel = provider.Configured
            ? $"{provider.Label} conectado · {provider.StatusLabel}"
            : $"{provider.Label}: {provider.Description}";
    }

    public async Task LoadChatHistoryAsync()
    {
        if (!IsActivated)
        {
            ChatStatusLabel = "Ative o SharedBrain para conversar com contexto.";
            return;
        }
        await RefreshChatEngineStatusAsync();
        await ExecuteChatAsync(async () =>
        {
            ChatStatusLabel = "Carregando conversas do SharedBrain…";
            var history = await _api.GetChatHistoryAsync(_chatSessionId);
            Replace(ChatMessages, history.Messages);
            NotifyChatMessageState();
            if (string.IsNullOrWhiteSpace(_chatSessionId))
            {
                _chatSessionId = history.Sessions.LastOrDefault()?.Id ?? "";
            }
            ChatStatusLabel = !ChatEngine.Connected
                ? "Conecte um modelo em Modelos para começar."
                : ChatMessages.Count > 0
                    ? "Histórico carregado. Continue a conversa com ContextPack."
                    : "Pergunte algo para gerar o primeiro ContextPack do chat.";
        });
    }

    public async Task SendChatMessageAsync()
    {
        if (!CanSendChat) return;
        var message = ChatInput.Trim();
        ChatInput = "";
        await ExecuteChatAsync(async () =>
        {
            ChatStatusLabel = "Preparando ContextPack e chamando o modelo conectado…";
            var result = await _api.SendChatTurnAsync(message, _chatSessionId);
            _chatSessionId = result.SessionId;
            AddOrReplace(ChatMessages, result.UserMessage);
            AddOrReplace(ChatMessages, result.AssistantMessage);
            NotifyChatMessageState();
            ChatContextLabel =
                result.ContextExport is not null && result.ContextExport.FileCount > 0
                    ? $"{result.ContextPack.TokenSavings:N0} tokens evitados · {result.ContextExport.SummaryLabel}"
                    : $"{result.ContextPack.TokenSavings:N0} tokens evitados · {result.ContextPack.QualityLabel}";
            ChatCampaignLabel = string.IsNullOrWhiteSpace(result.Campaign.Id)
                ? "Campanha aguardando criação"
                : $"Campanha {ShortId(result.Campaign.Id)} · {result.Campaign.StatusLabel}";
            ChatStatusLabel = string.IsNullOrWhiteSpace(result.RoutePlan.Provider)
                ? "Resposta registrada na memória auditável."
                : $"Resposta via {result.RoutePlan.SummaryLabel}. Recibo {ShortId(result.ProviderUsage.InvocationId)}.";
        });
        if (!HasError) await RefreshAsync();
    }

    public async Task DeactivateAsync()
    {
        await ExecuteAsync(async () =>
        {
            StatusMessage = "Desativando o processamento local…";
            await _api.DeactivateAsync();
        });
        if (!HasError) await RefreshAsync();
    }

    public async Task CreatePairingCodeAsync()
    {
        if (!IsActivated) return;
        await ExecuteAsync(async () =>
        {
            if (!Pairing.NetworkEnabled)
            {
                StatusMessage = "Preparando canal de jobs do núcleo cloud…";
                await _api.EnableNetworkAsync();
            }
            StatusMessage = "Preparando vínculo seguro de worker…";
            var response = await _api.CreatePairingCodeAsync();
            PairingCode = response.Code;
            PairingExpiresLabel = response.ExpiresLabel;
            PairingCoordinatorUrl = response.CoordinatorUrls
                .FirstOrDefault(url => !url.Contains("127.0.0.1"))
                ?? response.CoordinatorUrls.FirstOrDefault()
                ?? "";
            StatusMessage = "Código criado. Ele funciona uma única vez.";
        });
        if (!HasError)
        {
            var code = PairingCode;
            var expires = PairingExpiresLabel;
            var url = PairingCoordinatorUrl;
            await RefreshAsync();
            PairingCode = code;
            PairingExpiresLabel = expires;
            PairingCoordinatorUrl = url;
        }
    }

    public async Task RunCampaignAsync(string campaignId)
    {
        await ExecuteAsync(async () =>
        {
            StatusMessage = "Executando especialistas e verificadores…";
            await _api.RunCampaignAsync(campaignId);
        });
        if (!HasError) await RefreshAsync();
    }

    public async Task DecideCampaignAsync(string campaignId, string decision)
    {
        await ExecuteAsync(async () =>
        {
            StatusMessage = decision == "accept"
                ? "Aceitando a versão verificada…"
                : "Reabrindo a campanha para outra iteração…";
            await _api.DecideCampaignAsync(
                campaignId,
                decision,
                decision == "accept"
                    ? "Entrega aprovada no aplicativo desktop."
                    : "Usuário solicitou outra iteração no aplicativo desktop.");
        });
        if (!HasError) await RefreshAsync();
    }

    public async Task UpdateComputePolicyAsync(ComputeNodeItem node)
    {
        await ExecuteAsync(async () =>
        {
            StatusMessage = $"Atualizando limites de compute de {node.Name}…";
            await _api.SetComputePolicyAsync(node);
        });
        if (!HasError) await RefreshAsync();
    }

    public async Task ImportTraceFileAsync(string filePath, string sourceName)
    {
        if (!IsActivated) return;
        await ExecuteAsync(async () =>
        {
            StatusMessage = "Importando chat autorizado para o UniBrain…";
            var imported = await _api.ImportTraceFileAsync(filePath, sourceName);
            StatusMessage = $"Importação concluída: {imported.SummaryLabel}.";
        });
        if (!HasError) await RefreshAsync();
    }

    public async Task<SourceImportResponse?> ImportAuthorizedSourceFileAsync(
        string filePath,
        string sourceName)
    {
        if (!IsActivated)
        {
            ChatStatusLabel = "Ative o SharedBrain para anexar fontes autorizadas.";
            return null;
        }

        SourceImportResponse? imported = null;
        await ExecuteAsync(async () =>
        {
            StatusMessage = "Anexando fonte autorizada ao SharedBrain…";
            imported = await _api.ImportAuthorizedSourceFileAsync(filePath, sourceName);
            StatusMessage = $"Fonte anexada: {imported.SummaryLabel}.";
            ChatStatusLabel = "Fonte autorizada pronta para o próximo ContextPack.";
        });
        if (!HasError) await RefreshAsync();
        return imported;
    }

    public async Task LoadWorkspaceIdeAsync()
    {
        await ExecuteAsync(async () =>
        {
            WorkspaceStatusLabel = "Lendo arquivos, checkpoints e propostas seguras do workspace...";
            var files = await _api.GetWorkspaceFilesAsync();
            var checkpoints = await _api.GetJobCheckpointsAsync();
            WorkspaceRootLabel = files.WorkspaceRoot;
            Replace(WorkspaceFiles, files.Files.OrderBy(item => item.Path));
            Replace(JobCheckpoints, checkpoints.Checkpoints.OrderByDescending(item => item.CreatedAt));
            WorkspaceStatusLabel = $"{files.SummaryLabel} · {JobCheckpoints.Count:N0} checkpoints auditaveis";
            if (!HasWorkspaceFile && WorkspaceFiles.Count > 0)
            {
                await OpenWorkspaceFileCoreAsync(WorkspaceFiles[0].Path);
            }
        });
    }

    public async Task OpenWorkspaceFileAsync(string path)
    {
        if (string.IsNullOrWhiteSpace(path)) return;
        await ExecuteAsync(async () => await OpenWorkspaceFileCoreAsync(path));
    }

    public async Task SearchWorkspaceAsync()
    {
        if (string.IsNullOrWhiteSpace(WorkspaceSearchQuery) || WorkspaceSearchQuery.Trim().Length < 2)
        {
            WorkspaceStatusLabel = "Digite pelo menos 2 caracteres para buscar.";
            return;
        }

        await ExecuteAsync(async () =>
        {
            WorkspaceStatusLabel = "Buscando no workspace autorizado...";
            var results = await _api.SearchWorkspaceAsync(WorkspaceSearchQuery.Trim());
            Replace(WorkspaceSearchResults, results.Results);
            WorkspaceStatusLabel = results.SummaryLabel;
        });
    }

    public async Task PreviewWorkspaceDiffAsync()
    {
        if (!CanPreviewWorkspaceDiff) return;
        await ExecuteAsync(async () =>
        {
            WorkspaceStatusLabel = "Gerando diff auditavel...";
            var proposal = await _api.PreviewWorkspaceDiffAsync(
                SelectedWorkspacePath,
                WorkspaceProposedContent,
                WorkspacePatchReason);
            AddOrReplace(WorkspacePatchProposals, proposal);
            SelectedWorkspacePatchProposal = proposal;
            WorkspaceDiff = proposal.Diff;
            WorkspaceStatusLabel = proposal.StatusLabel;
        });
    }

    public async Task ApplySelectedWorkspacePatchAsync()
    {
        if (SelectedWorkspacePatchProposal is null || !SelectedWorkspacePatchProposal.CanApply) return;
        await ExecuteAsync(async () =>
        {
            WorkspaceStatusLabel = "Aplicando patch aprovado...";
            var applied = await _api.ApplyWorkspacePatchAsync(SelectedWorkspacePatchProposal.Id);
            AddOrReplace(WorkspacePatchProposals, applied);
            SelectedWorkspacePatchProposal = applied;
            WorkspaceDiff = applied.Diff;
            await OpenWorkspaceFileCoreAsync(applied.Path);
            WorkspaceStatusLabel = $"Patch aplicado em {applied.Path}.";
        });
    }

    public async Task QueueWorkspaceTerminalAsync()
    {
        await ExecuteAsync(async () =>
        {
            WorkspaceStatusLabel = "Enfileirando terminal com aprovacao humana...";
            var excerpt = WorkspaceFileContent[..Math.Min(WorkspaceFileContent.Length, 1800)];
            var context = HasWorkspaceFile
                ? $"# Workspace\nArquivo: {SelectedWorkspacePath}\n\n```text\n{excerpt}\n```"
                : "# Workspace\nNenhum arquivo selecionado.";
            var terminal = await _api.SpawnWorkspaceTerminalAsync(
                "sharedbrain-ide",
                HasWorkspaceFile ? $"Revisar {SelectedWorkspacePath}" : "Workspace terminal",
                "Sessao approval-gated criada pela bancada Workspace; executar somente em worktree reversivel.",
                context);
            WorkspaceStatusLabel = $"Terminal {terminal.Id} em fila manual.";
        });
    }

    private async Task OpenWorkspaceFileCoreAsync(string path)
    {
        var file = await _api.ReadWorkspaceFileAsync(path);
        SelectedWorkspacePath = file.Path;
        WorkspaceFileContent = file.Content;
        WorkspaceProposedContent = file.Content;
        WorkspaceDiff = "";
        WorkspaceStatusLabel = $"{file.Path} · {file.EditLabel}";
    }

    private void ApplyOverview(LiveOverview overview)
    {
        Profile = overview.Profile;
        Metrics = overview.Metrics;
        Pairing = overview.Pairing;
        Rewards = overview.Rewards;
        Telemetry = overview.Telemetry;
        Trace = overview.Trace;
        Replace(Sources, overview.Sources);
        Replace(MemoryUnits, overview.MemoryUnits);
        Replace(ContextPacks, overview.ContextPacks.OrderByDescending(item => item.Id));
        Replace(ComputeNodes, overview.ComputeNodes.OrderByDescending(item => item.Kind == "core"));
        Replace(Jobs, overview.Jobs.OrderByDescending(item => item.Id));
        Replace(JobCheckpoints, overview.JobCheckpoints.OrderByDescending(item => item.CreatedAt));
        Replace(Verifications, overview.Verifications.OrderByDescending(item => item.Id));
        Replace(Campaigns, overview.Campaigns.OrderByDescending(item => item.Id));
        Replace(CampaignAgents, overview.CampaignAgents);
        Replace(WorkReceipts, overview.WorkReceipts.OrderByDescending(item => item.Id));
        Replace(RewardBlocks, overview.Rewards.Blocks.OrderByDescending(item => item.Height));
        Replace(RewardAccounts, overview.Rewards.Accounts.OrderByDescending(item => item.Balance));
        Replace(LiveTreeNodes, overview.Trace.Nodes);
        Replace(LiveTreeEdges, overview.Trace.Edges);
        Replace(Activity, overview.Activity);
        OnPropertyChanged(nameof(Campaigns));
        OnPropertyChanged(nameof(Jobs));
        OnPropertyChanged(nameof(JobCheckpoints));
        OnPropertyChanged(nameof(WorkReceipts));
        OnPropertyChanged(nameof(ComputeNodes));
        OnPropertyChanged(nameof(LiveTreeNodes));
        OnPropertyChanged(nameof(LiveTreeEdges));
        NotifyDerivedProperties();
    }

    private async Task ExecuteAsync(Func<Task> action)
    {
        IsBusy = true;
        ErrorMessage = null;
        try { await action(); }
        catch (Exception error)
        {
            IsConnected = false;
            ErrorMessage = error.Message;
            StatusMessage = "Não foi possível concluir a operação.";
            OnPropertyChanged(nameof(ConnectionLabel));
        }
        finally { IsBusy = false; }
    }

    private async Task ExecuteChatAsync(Func<Task> action)
    {
        IsChatBusy = true;
        ErrorMessage = null;
        try { await action(); }
        catch (Exception error)
        {
            ErrorMessage = error.Message;
            ChatStatusLabel = error.Message;
        }
        finally { IsChatBusy = false; }
    }

    private string ChatUnavailable()
    {
        if (!IsActivated)
            return "Ative o SharedBrain neste PC para liberar contexto, memória e chat.";
        return ChatEngine.Connected
            ? "Modelo conectado. O SharedBrain prepara o contexto e usa o motor escolhido por você."
            : "Conecte seu modelo preferido em Modelos. Chaves não são salvas no state.";
    }

    private void NotifyDerivedProperties()
    {
        OnPropertyChanged(nameof(IsActivated));
        OnPropertyChanged(nameof(IsInitializing));
        OnPropertyChanged(nameof(IsNotActivated));
        OnPropertyChanged(nameof(CanUseChat));
        OnPropertyChanged(nameof(CanSendChat));
        OnPropertyChanged(nameof(HasChatMessages));
        OnPropertyChanged(nameof(IsChatEmpty));
        OnPropertyChanged(nameof(ChatEngineLabel));
        OnPropertyChanged(nameof(ChatUnavailableLabel));
        OnPropertyChanged(nameof(ChatComposerModeLabel));
        OnPropertyChanged(nameof(ChatEmptyHeadline));
        OnPropertyChanged(nameof(ChatEmptySubtitle));
        OnPropertyChanged(nameof(CanShowSetupChoices));
        OnPropertyChanged(nameof(ShowSetupChoices));
        OnPropertyChanged(nameof(HasData));
        OnPropertyChanged(nameof(ConnectionLabel));
        OnPropertyChanged(nameof(CoreHeadline));
        OnPropertyChanged(nameof(CoreDescription));
        OnPropertyChanged(nameof(WorkerConnectionLabel));
        OnPropertyChanged(nameof(WorkspaceLabel));
        OnPropertyChanged(nameof(PrimaryNodeName));
        OnPropertyChanged(nameof(NodeCountLabel));
        OnPropertyChanged(nameof(ActivationActionLabel));
        OnPropertyChanged(nameof(CloudFlowLabel));
        OnPropertyChanged(nameof(ContextReuseLabel));
        OnPropertyChanged(nameof(JobsAcceptedLabel));
        OnPropertyChanged(nameof(AvoidedTimeCostLabel));
        OnPropertyChanged(nameof(PrivacyProtectedLabel));
        OnPropertyChanged(nameof(SbrGateLabel));
        OnPropertyChanged(nameof(SavingsHeadline));
        OnPropertyChanged(nameof(NetworkActionLabel));
        OnPropertyChanged(nameof(CampaignCountLabel));
        OnPropertyChanged(nameof(ReceiptCountLabel));
        OnPropertyChanged(nameof(LiveTreeHeadline));
        OnPropertyChanged(nameof(LiveTreeRuntimeLabel));
        OnPropertyChanged(nameof(LiveTreeVendorLabel));
        OnPropertyChanged(nameof(LocalModelHostLabel));
        OnPropertyChanged(nameof(LocalModelGpuLabel));
        OnPropertyChanged(nameof(RecommendedLocalModelLabel));
        OnPropertyChanged(nameof(HasWorkspaceFile));
        OnPropertyChanged(nameof(CanPreviewWorkspaceDiff));
        OnPropertyChanged(nameof(CanApplyWorkspacePatch));
        OnPropertyChanged(nameof(SelectedWorkspacePatchLabel));
    }

    private void NotifyChatMessageState()
    {
        OnPropertyChanged(nameof(HasChatMessages));
        OnPropertyChanged(nameof(IsChatEmpty));
        OnPropertyChanged(nameof(ChatEmptyHeadline));
        OnPropertyChanged(nameof(ChatEmptySubtitle));
    }

    private static void Replace<T>(ObservableCollection<T> target, IEnumerable<T> items)
    {
        target.Clear();
        foreach (var item in items) target.Add(item);
    }

    private static void AddOrReplace(
        ObservableCollection<ChatMessageItem> target,
        ChatMessageItem? item)
    {
        if (item is null || string.IsNullOrWhiteSpace(item.Id)) return;
        var existing = target.FirstOrDefault(message => message.Id == item.Id);
        if (existing is not null) target.Remove(existing);
        target.Add(item);
    }

    private static void AddOrReplace(
        ObservableCollection<WorkspacePatchProposal> target,
        WorkspacePatchProposal? item)
    {
        if (item is null || string.IsNullOrWhiteSpace(item.Id)) return;
        var existing = target.FirstOrDefault(proposal => proposal.Id == item.Id);
        if (existing is not null) target.Remove(existing);
        target.Insert(0, item);
    }

    private static string ShortId(string value) =>
        string.IsNullOrWhiteSpace(value)
            ? ""
            : value.Length <= 12
                ? value
                : value[..12];

    private bool Set<T>(ref T field, T value, [CallerMemberName] string? name = null)
    {
        if (EqualityComparer<T>.Default.Equals(field, value)) return false;
        field = value;
        OnPropertyChanged(name);
        return true;
    }

    private void OnPropertyChanged([CallerMemberName] string? name = null) =>
        PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(name));

    public event PropertyChangedEventHandler? PropertyChanged;
}
