# SharedBrain community launch copy

These drafts are ready for the public repository. Adapt the opening sentence to each community and avoid posting the same wording repeatedly.

## GitHub repository description

Open-source, local-first infrastructure for persistent AI, auditable agents, distributed useful work, and a future decentralized intelligence economy.

## GitHub launch / Discussion

### Title

SharedBrain is open source — help build decentralized infrastructure for AI that remembers, works, and proves the result

### Body

I am Pedro, a solo builder working on a problem that kept repeating in every AI tool I used: the work disappears, while intelligence becomes increasingly concentrated.

We explain the same repository again. We paste the same decisions into another chat. Context windows fill with repetition. Agents produce something that is almost right, but we still need to reconstruct what they read, changed, tested, and concluded.

At the same time, a small number of platforms increasingly control the models, compute, interfaces, user context, and economics of AI. Switching providers often means losing continuity. Running locally protects privacy, but usually leaves the model isolated from the rest of the workflow.

SharedBrain is my attempt to make continuity, ownership, and verifiable contribution part of the infrastructure.

The thesis is simple:

- people and organizations should own their memory and decide what can leave their machine;
- models should be interchangeable specialists, not permanent owners of the user relationship;
- useful AI work should be traceable from context to result;
- idle compute should be able to contribute to bounded, reproducible jobs;
- contributors should eventually be rewarded for accepted useful work, not for collecting more personal data or generating meaningless hashes.

The current public alpha is a Windows-first, local-first AI workspace with:

- persistent, versioned Markdown memory;
- ContextPacks that select relevant evidence instead of replaying the entire history;
- a native chat that can use local models, cloud providers, or an application-level MOE router;
- an IDE workspace for reading, searching, and proposing diffs;
- human approval before patches, terminals, permissions, deletion, or production actions;
- long-running ImprovementCampaigns with specialists, QA, and review;
- UniBrain, a live graph from request and context to jobs, verification, receipts, and results;
- explicit CPU/GPU/RAM/battery/temperature limits for useful work;
- the foundations of Proof of Useful Work: bounded jobs, reproducible WorkReceipts, independent verification, and an auditable reward ledger.

The long-term direction is a decentralized intelligence economy: user-controlled nodes receive jobs compatible with their resources, specialists refine results, validators reproduce the work, and accepted contributions can be accounted for transparently. The goal is not to replace one AI monopoly with another platform or with speculative token mining. It is to build an open market for useful, verifiable intelligence while keeping private context under user control.

That economic layer is not live today. SharedBrain is an alpha, not a finished cloud service. SBR is a locked, non-transferable development ledger; there is no token sale, investment promise, or production permissionless network. Private memory, credentials, captured conversations, and the BSL VoiceTree source are not part of the public repository.

I am opening the code because a system that remembers projects and executes tools should be inspectable. Users should be able to see what context was selected, what left the machine, what an agent was allowed to do, and how a result was verified.

I am especially looking for contributors interested in:

- WinUI and accessibility;
- local inference and model benchmarking;
- context retrieval and evaluation;
- safe agent/tool contracts;
- privacy and redaction;
- Supabase/Postgres RLS;
- distributed scheduling and reproducible verification;
- mechanism design for Proof of Useful Work;
- graph visualization;
- documentation and reproducible fixtures.

Repository: https://github.com/GodSeason/sharedbrain

If you believe AI should be more persistent, inspectable, user-owned, and economically open, I would like to build this with you. Tell me where your workflow loses continuity today and what evidence you would require before trusting a decentralized useful-work network. Issues, critiques, benchmarks, research, and pull requests are welcome.

## Reddit post — English

### Title

I open-sourced SharedBrain: local-first AI infrastructure for persistent context and a decentralized useful-work economy

### Body

I’m a solo developer, and I built SharedBrain because I was tired of rebuilding the same mental context every time I changed chats, models, or coding tools — while more of the AI stack became concentrated behind a few platforms.

The pain was not only token cost. It was the feeling that useful work had no continuity:

- decisions disappeared between sessions;
- long histories became noisy;
- agents produced “almost right” work without a reliable trail;
- local models were private but disconnected from the rest of the workflow;
- cloud models were capable but made it hard to understand exactly what context was sent;
- long tasks ended when the chat ended.

My thesis is that users should own their memory, models should compete as interchangeable specialists, and useful AI work should be verifiable from the original context to the final result.

SharedBrain tries to connect those pieces:

- versioned Markdown memory;
- ContextPacks with relevance and quality checks;
- native chat with local models, cloud BYOK, and an app-level MOE router;
- an approval-gated repository workspace;
- campaigns that keep refining with architecture, implementation, QA, security, performance, and review roles;
- a UniBrain graph showing request → context → job → verification → result;
- reproducible work receipts and explicit resource limits;
- foundations for Proof of Useful Work, where nodes contribute bounded jobs and validators independently reproduce accepted results.

The long-term idea is a decentralized intelligence economy: useful compute and specialist work can be measured, verified, and rewarded without paying for surveillance, data volume, or meaningless hashing. Private raw context should remain local; the network should receive only authorized jobs, hashes, receipts, and permitted artifacts.

This is an alpha, not a polished promise. The cloud control plane is not enabled by default, mobile is experimental, the Windows installer is not signed yet, and the SBR ledger is locked/non-transferable. There is no token sale or investment promise.

I published a clean Apache-2.0 snapshot. It excludes my private project history, captures, secrets, binaries, and the VoiceTree BSL source.

Repository: https://github.com/GodSeason/sharedbrain

I’d value hard feedback from people working on local LLMs, agent safety, IDE tooling, retrieval/context evaluation, distributed systems, mechanism design, and self-hosted infrastructure. What would make a decentralized useful-work network technically credible rather than another crypto narrative?

## Reddit post — Português

### Título

Abri o SharedBrain: infraestrutura local de IA persistente e uma futura economia descentralizada de trabalho útil

### Corpo

Sou uma pessoa construindo o SharedBrain e decidi abrir o núcleo do projeto.

Ele nasceu de duas inquietações. A primeira é prática: todo trabalho com IA parece recomeçar. A gente explica o projeto de novo, perde decisões entre chats, enche a janela de contexto com repetição e recebe respostas “quase certas” que ainda exigem reconstruir tudo manualmente.

A segunda é estrutural: modelos, processamento, interfaces, memória dos usuários e economia estão ficando concentrados em poucas empresas. Quando trocamos de plataforma, perdemos continuidade. Quando executamos um modelo local, ganhamos privacidade, mas geralmente ficamos isolados do restante do fluxo.

O SharedBrain parte de uma ideia: a memória deve pertencer ao usuário, os modelos devem funcionar como especialistas substituíveis e todo trabalho de IA deveria poder ser auditado do contexto ao resultado.

O projeto tenta transformar essa ideia em infraestrutura:

- memória Markdown versionada;
- ContextPacks que escolhem apenas o contexto relevante e comparam a qualidade com o histórico completo;
- chat próprio com modelos locais, cloud BYOK e roteamento MOE no nível da aplicação;
- workspace estilo IDE para ler, buscar e propor diffs;
- aprovação humana antes de patch, terminal, permissões, exclusão ou produção;
- campanhas longas com arquitetura, implementação, QA, segurança, performance e revisão;
- UniBrain para visualizar requisição, contexto, job, verificação e resultado;
- limites explícitos de CPU, GPU, RAM, bateria e temperatura;
- fundações de Proof of Useful Work: jobs limitados, recibos reproduzíveis, verificação independente e um ledger auditável.

A direção de longo prazo é uma economia descentralizada de inteligência. Máquinas controladas pelos próprios usuários recebem apenas jobs compatíveis com seus recursos e permissões. Especialistas refinam resultados, verificadores reproduzem o trabalho e contribuições realmente aceitas podem ser contabilizadas de forma transparente.

Não quero trocar o monopólio de algumas plataformas por outro monopólio disfarçado de token. A recompensa deve vir de trabalho útil, qualidade, eficiência e reprodutibilidade — nunca do volume de dados pessoais coletados ou de processamento desperdiçado sem finalidade.

Essa economia ainda não está ativa. O projeto está em alpha, o núcleo cloud não vem habilitado por padrão, mobile é experimental, o instalador ainda não é assinado e o ledger SBR continua bloqueado e não transferível. Não existe venda de token nem promessa de investimento.

O repositório público é um snapshot Apache-2.0 limpo: não contém meu histórico privado, conversas capturadas, credenciais, binários ou o código BSL do VoiceTree.

Repositório: https://github.com/GodSeason/sharedbrain

Quero formar uma comunidade com pessoas interessadas em modelos locais, contexto/retrieval, segurança de agentes, IDEs, WinUI, sistemas distribuídos, verificação reproduzível, desenho de incentivos, grafos e documentação. Críticas técnicas são tão bem-vindas quanto código.

Se você também acredita que inteligência pode ser persistente, auditável, controlada pelo usuário e economicamente mais aberta, quero ouvir sua visão. Onde o seu fluxo atual mais perde contexto? E que provas uma rede de trabalho útil precisaria apresentar para conquistar sua confiança?
