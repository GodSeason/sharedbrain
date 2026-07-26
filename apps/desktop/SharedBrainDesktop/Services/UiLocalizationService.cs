using System.Text.RegularExpressions;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace SharedBrainDesktop.Services;

public static class UiLocalizationService
{
    private static readonly IReadOnlyDictionary<string, string> EnglishByPortuguese =
        new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["A árvore de processamento do SharedBrain: app autorizado, requisição, ContextPack, bloco, agentes, verificação, resultado e SBR em tempo real."] =
                "SharedBrain's processing tree: authorized app, request, ContextPack, block, agents, verification, result, and SBR in real time.",
            ["A chave fica protegida por DPAPI; nunca vai para state, logs ou Supabase."] =
                "The key is protected by DPAPI; it never goes to state, logs, or Supabase.",
            ["A interface muda imediatamente e a escolha fica salva neste computador."] =
                "The interface updates immediately and your choice is saved on this computer.",
            ["A navegação e as configurações mudam imediatamente. As demais telas serão traduzidas progressivamente."] =
                "The interface updates immediately and your choice is saved on this computer.",
            ["Abrir"] = "Open",
            ["Abrir UniBrain"] = "Open UniBrain",
            ["Aceitar"] = "Accept",
            ["Aceitos"] = "Accepted",
            ["Ative o SharedBrain neste PC."] = "Enable SharedBrain on this PC.",
            ["Ative o SharedBrain neste PC"] = "Enable SharedBrain on this PC",
            ["Ative o SharedBrain para abrir a bancada do projeto."] =
                "Enable SharedBrain to open the project workspace.",
            ["Ativo"] = "Active",
            ["Adicionar ao SharedBrain"] = "Add to SharedBrain",
            ["Anexa documentos, notas, imagens e exports autorizados como memória auditável."] =
                "Attach authorized documents, notes, images, and exports as auditable memory.",
            ["Anexar fonte autorizada"] = "Attach authorized source",
            ["Aparência e idioma"] = "Appearance and language",
            ["Aplicar"] = "Apply",
            ["Arquivos"] = "Files",
            ["Ativar MOE"] = "Enable MOE",
            ["Ativar SharedBrain neste PC"] = "Enable SharedBrain on this PC",
            ["Atividade"] = "Activity",
            ["Atualizar"] = "Refresh",
            ["Atualizar análise"] = "Refresh analysis",
            ["Atualizar contexto"] = "Refresh context",
            ["Autonomia controlada"] = "Controlled autonomy",
            ["Autonomia reversível"] = "Reversible autonomy",
            ["Bancada local para ler o projeto, buscar contexto, propor patches auditáveis e acompanhar checkpoints de jobs."] =
                "A local workspace to read the project, search context, propose auditable patches, and track job checkpoints.",
            ["Bateria mínima"] = "Minimum battery",
            ["blocos"] = "blocks",
            ["Blocos úteis"] = "Useful blocks",
            ["Blocos recebidos"] = "Blocks received",
            ["Blocos SBR"] = "SBR blocks",
            ["Busca"] = "Search",
            ["Buscar"] = "Search",
            ["Buscar no projeto"] = "Search the project",
            ["Cada resposta autorizada vira uma campanha com gerente, especialistas, verificação e decisão humana."] =
                "Every authorized response becomes a campaign with a manager, specialists, verification, and human decision.",
            ["Campanha"] = "Campaign",
            ["Campanhas"] = "Campaigns",
            ["Catálogo local"] = "Local catalog",
            ["Catálogo cloud ainda não carregado."] = "Cloud catalog has not loaded yet.",
            ["Carregando"] = "Loading",
            ["Carregando SharedBrain…"] = "Loading SharedBrain…",
            ["Chave BYOK"] = "BYOK key",
            ["Chave transitória"] = "Temporary key",
            ["Checkpoints de jobs"] = "Job checkpoints",
            ["Claro"] = "Light",
            ["Como os workers se encontram"] = "How workers meet",
            ["Conectar"] = "Connect",
            ["Conectar e usar"] = "Connect and use",
            ["Conectar modelo"] = "Connect model",
            ["Conectado ao núcleo cloud"] = "Connected to the cloud core",
            ["Conectado ao núcleo cloud autorizado."] = "Connected to the authorized cloud core.",
            ["Conecte um modelo para responder"] = "Connect a model to get responses",
            ["Conecte um modelo em Modelos para começar."] = "Connect a model in Models to get started.",
            ["Conecte Qwen, GLM ou DeepSeek com BYOK protegido por DPAPI."] =
                "Connect Qwen, GLM, or DeepSeek with BYOK protected by DPAPI.",
            ["Conectores avançados"] = "Advanced connectors",
            ["Configurações"] = "Settings",
            ["Contas SBR"] = "SBR accounts",
            ["Conteúdo atual"] = "Current content",
            ["Contexto do projeto"] = "Project context",
            ["Contexto reaproveitado"] = "Reused context",
            ["Contexto usado"] = "Context used",
            ["Contexto pronto para reaproveitar"] = "Context ready to reuse",
            ["contextos"] = "contexts",
            ["ContextPack reduz repetição antes da tarefa."] =
                "ContextPack reduces repetition before the task.",
            ["contra histórico integral"] = "against full history",
            ["Controle e transparência"] = "Control and transparency",
            ["Copiar"] = "Copy",
            ["Credenciais, cookies e chaves"] = "Credentials, cookies, and keys",
            ["Criar campanha UniBrain"] = "Create UniBrain campaign",
            ["Dados financeiros"] = "Financial data",
            ["Dados brutos e segredos ficam neste PC"] = "Raw data and secrets stay on this PC",
            ["Defina quanto deste PC o SharedBrain pode usar para minerar jobs úteis. O scheduler rejeita tarefas acima desses limites."] =
                "Choose how much of this PC SharedBrain can use to mine useful jobs. The scheduler rejects tasks above these limits.",
            ["Desativar"] = "Deactivate",
            ["Desativar interrompe novas sincronizações e revoga o consentimento atual. A memória já criada permanece local para auditoria e pode ser removida em uma etapa separada."] =
                "Deactivating stops new syncs and revokes the current consent. Existing memory remains local for auditing and can be removed in a separate step.",
            ["Diff auditável"] = "Auditable diff",
            ["Equilibrado"] = "Balanced",
            ["Escolha MOE Auto, Qwen, GLM, DeepSeek, modelo local ou endpoint compatível."] =
                "Choose MOE Auto, Qwen, GLM, DeepSeek, a local model, or a compatible endpoint.",
            ["Escolha um modelo local para rodar sem chave/API externa."] =
                "Choose a local model to run without an external key/API.",
            ["Escolha por função: chat principal, leve, raciocínio, código, longo contexto ou nós fortes. “Contexto máximo” é a janela teórica; “recomendado neste nó” é o limite seguro calculado para sua máquina."] =
                "Choose by role: main chat, lightweight, reasoning, code, long context, or powerful nodes. “Maximum context” is the theoretical window; “recommended on this node” is the safe limit calculated for your machine.",
            ["Escuro"] = "Dark",
            ["Estado do SharedBrain"] = "SharedBrain status",
            ["Este nó"] = "This node",
            ["Este PC está minerando jobs úteis."] = "This PC is mining useful jobs.",
            ["Este PC trabalha para o núcleo cloud: recebe blocos úteis, executa jobs dentro dos seus limites e devolve recibos verificáveis."] =
                "This PC works for the cloud core: it receives useful blocks, runs jobs within your limits, and returns verifiable receipts.",
            ["Executar / continuar"] = "Run / continue",
            ["Fluxo"] = "Flow",
            ["Fontes autorizadas"] = "Authorized sources",
            ["Fontes e memória"] = "Sources and memory",
            ["Histórico do navegador"] = "Browser history",
            ["Idioma da interface"] = "Interface language",
            ["Importar chat JSON"] = "Import chat JSON",
            ["Início"] = "Home",
            ["Instalar recomendado"] = "Install recommended",
            ["Instale um modelo local open-source ou open-weights e use no Chat sem chave externa. O SharedBrain prepara o ContextPack; o modelo roda neste PC."] =
                "Install an open-source or open-weights local model and use it in Chat without an external key. SharedBrain prepares the ContextPack; the model runs on this PC.",
            ["janela alvo de bloco"] = "target block window",
            ["Jobs aceitos"] = "Accepted jobs",
            ["Jobs úteis"] = "Useful jobs",
            ["Jobs recentes"] = "Recent jobs",
            ["Ledger de Proof of Useful Work: SBR é emitido por blocos úteis aceitos, com transferências bloqueadas até os gates técnico, jurídico e regulatório."] =
                "Proof of Useful Work ledger: SBR is issued for accepted useful blocks, with transfers locked until technical, legal, and regulatory gates are cleared.",
            ["limite máximo de SBR"] = "maximum SBR supply",
            ["Limites deste worker"] = "This worker's limits",
            ["Máximo"] = "Maximum",
            ["Médio"] = "Medium",
            ["Métricas básicas deste computador"] = "Basic metrics from this computer",
            ["Memória"] = "Memory",
            ["memórias relevantes"] = "relevant memories",
            ["Metadados e texto do workspace autorizado"] = "Metadata and text from the authorized workspace",
            ["Mineração"] = "Useful work",
            ["Modelo"] = "Model",
            ["Modelos"] = "Models",
            ["Modo"] = "Mode",
            ["MOE Auto escolhe o melhor modelo para chat, IDE e raciocinio."] =
                "MOE Auto chooses the best model for chat, IDE work, and reasoning.",
            ["Motivo do patch"] = "Patch reason",
            ["Não há conexão direta entre computadores. Cada worker aparece quando aceita uma tarefa/bloco do núcleo cloud e retorna um recibo auditável."] =
                "Computers do not connect directly. Each worker appears when it accepts a task/block from the cloud core and returns an auditable receipt.",
            ["Nós auditáveis"] = "Auditable nodes",
            ["Novo chat"] = "New chat",
            ["Nunca entram na telemetria: conteúdo privado, nomes de arquivos, memória bruta, .env, cookies, credenciais ou chaves privadas."] =
                "Telemetry never includes private content, file names, raw memory, .env files, cookies, credentials, or private keys.",
            ["O núcleo aparece aqui depois da ativação."] = "The core appears here after activation.",
            ["O que acontece ao vivo"] = "What happens live",
            ["O que está autorizado"] = "What is authorized",
            ["O que está sendo usado"] = "What is being used",
            ["O SharedBrain nunca envia arquivos, segredos ou fontes novas sem ação explícita sua."] =
                "SharedBrain never sends files, secrets, or new sources without your explicit action.",
            ["O SharedBrain precisa da sua atenção"] = "SharedBrain needs your attention",
            ["O SharedBrain usa apenas contexto autorizado, transforma em Markdown auditável e mostra exatamente o que entrou no raciocínio."] =
                "SharedBrain uses only authorized context, turns it into auditable Markdown, and shows exactly what was used.",
            ["O tema escuro é o padrão em novas instalações."] = "Dark is the default theme for new installations.",
            ["O worker minera jobs úteis e recebe SBR apenas quando o recibo é aceito."] =
                "The worker mines useful jobs and receives SBR only when the receipt is accepted.",
            ["Opcional para conversar usando o Codex instalado nesta máquina. Nada é chamado por padrão."] =
                "Optional: chat using Codex installed on this computer. Nothing is called by default.",
            ["Opcional para endpoint externo"] = "Optional external endpoint",
            ["Opcional. Use se quiser conectar um endpoint local OpenAI-compatible, Codex local ou outro modelo escolhido por você. Chaves transitórias ficam só em memória."] =
                "Optional. Connect a local OpenAI-compatible endpoint, local Codex, or another model you choose. Temporary keys stay in memory only.",
            ["Opcional; fica só em memória nesta execução"] = "Optional; kept in memory for this session only",
            ["Os agentes trabalham somente no escopo isolado da campanha. Produção, pagamentos, permissões e exclusões continuam dependendo de aprovação humana."] =
                "Agents work only within the campaign's isolated scope. Production, payments, permissions, and deletions still require human approval.",
            ["Os computadores se encontram nas tarefas e blocos verificáveis; eles não se conectam diretamente."] =
                "Computers meet through verifiable tasks and blocks; they do not connect directly.",
            ["Pausar worker"] = "Pause worker",
            ["Pergunte alguma coisa"] = "Ask anything",
            ["Personalize o idioma, a aparência e o controle deste computador."] =
                "Personalize the language, appearance, and controls for this computer.",
            ["Planejar entrega"] = "Plan delivery",
            ["Política monetária"] = "Monetary policy",
            ["Prévia de rota"] = "Route preview",
            ["Prévia diff"] = "Diff preview",
            ["Prepara um prompt para resumir decisões, contexto e próximos passos."] =
                "Prepare a prompt to summarize decisions, context, and next steps.",
            ["Privacidade"] = "Privacy",
            ["Privacidade protegida"] = "Protected privacy",
            ["Processamento permitido"] = "Processing allowed",
            ["Processamento pausado"] = "Processing paused",
            ["Proposta"] = "Proposal",
            ["Provedor"] = "Provider",
            ["Provedor cloud"] = "Cloud provider",
            ["Puxar memória do projeto"] = "Load project memory",
            ["Reabrir"] = "Reopen",
            ["Recibos"] = "Receipts",
            ["Recibos de trabalho"] = "Work receipts",
            ["Recomendado para este PC"] = "Recommended for this PC",
            ["Recomendação será calculada pelo SharedBrain."] =
                "SharedBrain will calculate a recommendation.",
            ["recompensa inicial por bloco útil"] = "initial reward per useful block",
            ["recompensa só após verificação"] = "reward only after verification",
            ["Recursos"] = "Resources",
            ["Recursos locais limitados a tarefas úteis conhecidas"] =
                "Local resources limited to known useful tasks",
            ["Regerar"] = "Regenerate",
            ["Rejeitados"] = "Rejected",
            ["Repetição evitada"] = "Repetition avoided",
            ["Revise o que está autorizado, usado e protegido pelo SharedBrain."] =
                "Review what SharedBrain is authorized to use and protect.",
            ["Runtimes compatíveis"] = "Compatible runtimes",
            ["Salvar limites"] = "Save limits",
            ["sem segredos na telemetria"] = "no secrets in telemetry",
            ["Sem GPU dedicada detectada"] = "No dedicated GPU detected",
            ["SharedBrain ativo neste PC."] = "SharedBrain is active on this PC.",
            ["Silencioso"] = "Silent",
            ["Subterminais do UniBrain ficam restritos a worktrees/sandbox reversíveis; produção, pagamentos, permissões, exclusões e segurança exigem aprovação humana."] =
                "UniBrain subterminals stay inside reversible worktrees/sandboxes; production, payments, permissions, deletions, and security require human approval.",
            ["Supply emitido"] = "Issued supply",
            ["Supply máximo"] = "Maximum supply",
            ["Tarefa"] = "Task",
            ["Tema"] = "Theme",
            ["Temperatura máxima"] = "Maximum temperature",
            ["Tempo/custo evitado"] = "Time/cost avoided",
            ["tokens preparados"] = "tokens prepared",
            ["Traga contexto, memória e trabalho útil para esta conversa."] =
                "Bring context, memory, and useful work into this conversation.",
            ["Transforma a conversa em trabalho longo com especialistas e QA."] =
                "Turn the conversation into long-running work with specialists and QA.",
            ["Uma linha do tempo simples do que o SharedBrain fez e por quê."] =
                "A simple timeline of what SharedBrain did and why.",
            ["UniBrain mostra app, contexto, bloco, agente e verificação."] =
                "UniBrain shows the app, context, block, agent, and verification.",
            ["Usado agora"] = "Used now",
            ["Usar Codex local"] = "Use local Codex",
            ["Usar compatível"] = "Use compatible endpoint",
            ["Usar configuração do Windows"] = "Use Windows setting",
            ["Usar idioma do Windows"] = "Use Windows language",
            ["Use LocalAI, Jan, TextGen, LiteLLM, OpenRouter ou outro endpoint compatível com /chat/completions."] =
                "Use LocalAI, Jan, TextGen, LiteLLM, OpenRouter, or another endpoint compatible with /chat/completions.",
            ["Use Recursos para limitar CPU, GPU, RAM, bateria e temperatura antes de aceitar jobs."] =
                "Use Resources to limit CPU, GPU, RAM, battery, and temperature before accepting jobs.",
            ["Variável da chave"] = "Key environment variable",
            ["Veja contexto, blocos, agentes, jobs e recibos em tempo real."] =
                "See context, blocks, agents, jobs, and receipts in real time.",
            ["Ver mineração"] = "View useful work",
            ["Você ativa contexto local, memória auditável e mineração de jobs úteis. O núcleo cloud coordena; este PC executa apenas dentro dos limites autorizados."] =
                "You enable local context, auditable memory, and useful-job mining. The cloud core coordinates; this PC runs only within authorized limits.",
            ["Você autoriza o workspace deste PC, reaproveita contexto e permite processamento útil controlado. Segredos, cookies e chaves ficam fora."] =
                "You authorize this PC's workspace, reuse context, and allow controlled useful processing. Secrets, cookies, and keys stay out.",
            ["Você controla os limites"] = "You control the limits",
            ["Worker ativo"] = "Active worker",
            ["Worker conectado ao núcleo cloud."] = "Worker connected to the cloud core.",
            ["Worker deste PC"] = "This PC's worker",
            ["Worker minerando jobs úteis · production-ledger-locked · dados brutos ficam locais"] =
                "Worker mining useful jobs · production-ledger-locked · raw data stays local",
            ["Workers mineram jobs nos blocos"] = "Workers mine jobs inside blocks",
            ["NÚCLEO CLOUD"] = "CLOUD CORE",
            ["Qualidade"] = "Quality",
            ["ContextPack será preparado antes de responder."] = "ContextPack will be prepared before responding.",
            ["Cada resposta gera uma campanha UniBrain."] = "Every response creates a UniBrain campaign.",
            ["Conecte um modelo em Modelos para começar o Chat do SharedBrain."] =
                "Connect a model in Models to start SharedBrain Chat.",
            ["Conecte seu modelo e vamos lá."] = "Connect your model and let's get started.",
            ["Tudo pronto? Então vamos lá."] = "All set? Let's get started.",
            ["O Chat não chama nenhum provedor por padrão. Escolha seu modelo em Modelos para começar com segurança."] =
                "Chat does not call any provider by default. Choose your model in Models to get started safely.",
            ["O workspace inventory fica local. O núcleo cloud coordena jobs úteis; este PC executa, verifica e registra o resultado."] =
                "The workspace inventory stays local. The cloud core coordinates useful jobs; this PC runs, verifies, and records the result.",
            ["A nuvem solicita blocos compatíveis e este worker devolve recibos auditáveis dentro dos limites que você definiu."] =
                "The cloud requests compatible blocks and this worker returns auditable receipts within the limits you set.",
            ["Núcleo cloud → bloco útil → este PC → recibo verificado"] =
                "Cloud core → useful block → this PC → verified receipt",
            ["Ao ativar: contexto local + jobs úteis sob seus limites"] =
                "When enabled: local context + useful jobs within your limits",
            ["SBR emitido em ledger; transferência bloqueada"] =
                "SBR issued in the ledger; transfers locked",
            ["Economia será medida após a primeira sincronização"] =
                "Savings will be measured after the first sync",
            ["Economia medida a cada ContextPack"] = "Savings measured with every ContextPack",
            ["Núcleo cloud conectado"] = "Cloud core connected",
            ["O UniBrain aparece quando o SharedBrain receber contexto, tarefas ou compute."] =
                "UniBrain appears when SharedBrain receives context, tasks, or compute.",
            ["Ative o SharedBrain neste PC para liberar contexto, memória e chat."] =
                "Enable SharedBrain on this PC to unlock context, memory, and chat.",
            ["Modelo conectado. O SharedBrain prepara o contexto e usa o motor escolhido por você."] =
                "Model connected. SharedBrain prepares the context and uses the engine you selected.",
            ["Conecte seu modelo preferido em Modelos. Chaves não são salvas no state."] =
                "Connect your preferred model in Models. Keys are not saved in state.",
            ["Analisando este PC..."] = "Analyzing this PC...",
            ["Fato"] = "Fact",
            ["Preferência"] = "Preference",
            ["Decisão"] = "Decision",
            ["Evidência"] = "Evidence",
            ["Resumo"] = "Summary",
            ["Nenhum modelo conectado"] = "No model connected",
            ["Pronto para ativar"] = "Ready to enable",
            ["Worker local iniciando"] = "Local worker starting",
            ["SBR transferível"] = "Transferable SBR",
            ["MOE Auto desativado."] = "MOE Auto is disabled.",
            ["Não foi possível concluir a operação."] = "The operation could not be completed."
        };

    private static readonly IReadOnlyDictionary<string, string> PortugueseByEnglish =
        EnglishByPortuguese
            .GroupBy(pair => pair.Value, StringComparer.Ordinal)
            .ToDictionary(group => group.Key, group => group.First().Key, StringComparer.Ordinal);

    public static void Apply(DependencyObject? root)
    {
        if (root is null)
        {
            return;
        }

        LocalizeElement(root);

        var children = VisualTreeHelper.GetChildrenCount(root);
        for (var index = 0; index < children; index++)
        {
            Apply(VisualTreeHelper.GetChild(root, index));
        }
    }

    public static string LocalizeText(string? value) => Translate(value);

    private static void LocalizeElement(DependencyObject element)
    {
        switch (element)
        {
            case TextBlock textBlock when !string.IsNullOrWhiteSpace(textBlock.Text):
                textBlock.Text = Translate(textBlock.Text);
                break;
            case TextBox textBox when !string.IsNullOrWhiteSpace(textBox.PlaceholderText):
                textBox.PlaceholderText = Translate(textBox.PlaceholderText);
                break;
            case ComboBox comboBox:
                comboBox.Header = TranslateObject(comboBox.Header);
                comboBox.PlaceholderText = Translate(comboBox.PlaceholderText);
                break;
            case ToggleSwitch toggleSwitch:
                toggleSwitch.Header = TranslateObject(toggleSwitch.Header);
                break;
            case InfoBar infoBar:
                infoBar.Title = Translate(infoBar.Title);
                infoBar.Message = Translate(infoBar.Message);
                break;
            case ContentControl contentControl when contentControl.Content is string content:
                contentControl.Content = Translate(content);
                break;
        }
    }

    private static object? TranslateObject(object? value) =>
        value is string text ? Translate(text) : value;

    private static string Translate(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return value ?? string.Empty;
        }

        return App.Texts.EffectiveLanguage switch
        {
            "en-US" => ToEnglish(value),
            "pt-BR" => ToPortuguese(value),
            _ => value
        };
    }

    private static string ToEnglish(string value)
    {
        if (EnglishByPortuguese.TryGetValue(value, out var translated))
        {
            return translated;
        }

        return TranslatePatternsToEnglish(value);
    }

    private static string ToPortuguese(string value)
    {
        if (PortugueseByEnglish.TryGetValue(value, out var translated))
        {
            return translated;
        }

        return TranslatePatternsToPortuguese(value);
    }

    private static string TranslatePatternsToEnglish(string value)
    {
        var patterns = new (string Pattern, string Replacement)[]
        {
            (@"^(\d[\d.,]*) tokens evitados$", "$1 tokens saved"),
            (@"^(\d[\d.,]*) tokens poupados por contexto$", "$1 tokens saved per context"),
            (@"^(\d[\d.,]*) jobs aceitos$", "$1 accepted jobs"),
            (@"^(\d[\d.,]*) job aceito$", "$1 accepted job"),
            (@"^(\d[\d.,]*) jobs/blocos · (\d[\d.,]*) recibos$", "$1 jobs/blocks · $2 receipts"),
            (@"^(\d[\d.,]*) recibos aceitos · (\d[\d.,]*) rejeitados$", "$1 accepted receipts · $2 rejected"),
            (@"^(\d[\d.,]*) nós vivos · (\d[\d.,]*) blocos · (\d[\d.,]*) jobs$", "$1 live nodes · $2 blocks · $3 jobs"),
            (@"^(\d[\d.,]*) worker ativo$", "$1 active worker"),
            (@"^(\d[\d.,]*) workers ativos$", "$1 active workers"),
            (@"^(\d[\d.,]*) campanha ativa$", "$1 active campaign"),
            (@"^(\d[\d.,]*) campanhas ativas$", "$1 active campaigns"),
            (@"^(\d[\d.,]*) sinais do projeto$", "$1 project signals"),
            (@"^de (\d[\d.,]*) fontes$", "from $1 sources"),
            (@"^Qualidade compilada / baseline: (.+)$", "Compiled quality / baseline: $1"),
            (@"^Qualidade (.+)$", "Quality $1"),
            (@"^Confiança (.+)$", "Trust $1"),
            (@"^Carga (.+)$", "Load $1"),
            (@"^Até (.+) °C · bateria mín\. (.+)%$", "Up to $1 °C · min. battery $2%"),
            (@"^Limite (.+) CPU · (.+) GPU · (.+) GB$", "Limit $1 CPU · $2 GPU · $3 GB"),
            (@"^Bloco #(.+)$", "Block #$1"),
            (@"^(.+) máximo$", "$1 maximum"),
            (@"^Expira às (.+)$", "Expires at $1")
        };

        return ReplaceFirst(value, patterns);
    }

    private static string TranslatePatternsToPortuguese(string value)
    {
        var patterns = new (string Pattern, string Replacement)[]
        {
            (@"^(\d[\d.,]*) tokens saved$", "$1 tokens evitados"),
            (@"^(\d[\d.,]*) tokens saved per context$", "$1 tokens poupados por contexto"),
            (@"^(\d[\d.,]*) accepted jobs$", "$1 jobs aceitos"),
            (@"^(\d[\d.,]*) accepted job$", "$1 job aceito"),
            (@"^(\d[\d.,]*) jobs/blocks · (\d[\d.,]*) receipts$", "$1 jobs/blocos · $2 recibos"),
            (@"^(\d[\d.,]*) accepted receipts · (\d[\d.,]*) rejected$", "$1 recibos aceitos · $2 rejeitados"),
            (@"^(\d[\d.,]*) live nodes · (\d[\d.,]*) blocks · (\d[\d.,]*) jobs$", "$1 nós vivos · $2 blocos · $3 jobs"),
            (@"^(\d[\d.,]*) active worker$", "$1 worker ativo"),
            (@"^(\d[\d.,]*) active workers$", "$1 workers ativos"),
            (@"^(\d[\d.,]*) active campaign$", "$1 campanha ativa"),
            (@"^(\d[\d.,]*) active campaigns$", "$1 campanhas ativas"),
            (@"^(\d[\d.,]*) project signals$", "$1 sinais do projeto"),
            (@"^from (\d[\d.,]*) sources$", "de $1 fontes"),
            (@"^Compiled quality / baseline: (.+)$", "Qualidade compilada / baseline: $1"),
            (@"^Quality (.+)$", "Qualidade $1"),
            (@"^Trust (.+)$", "Confiança $1"),
            (@"^Load (.+)$", "Carga $1"),
            (@"^Up to (.+) °C · min\. battery (.+)%$", "Até $1 °C · bateria mín. $2%"),
            (@"^Limit (.+) CPU · (.+) GPU · (.+) GB$", "Limite $1 CPU · $2 GPU · $3 GB"),
            (@"^Block #(.+)$", "Bloco #$1"),
            (@"^(.+) maximum$", "$1 máximo"),
            (@"^Expires at (.+)$", "Expira às $1")
        };

        return ReplaceFirst(value, patterns);
    }

    private static string ReplaceFirst(
        string value,
        IEnumerable<(string Pattern, string Replacement)> patterns)
    {
        foreach (var (pattern, replacement) in patterns)
        {
            if (Regex.IsMatch(value, pattern, RegexOptions.CultureInvariant))
            {
                return Regex.Replace(
                    value,
                    pattern,
                    replacement,
                    RegexOptions.CultureInvariant);
            }
        }

        return value;
    }
}
