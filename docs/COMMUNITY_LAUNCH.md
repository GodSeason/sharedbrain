# SharedBrain community launch copy

These drafts are ready for the public repository. Adapt the opening sentence to each community and avoid posting the same wording repeatedly.

## GitHub repository description

Persistent, local-first AI workspace with auditable memory, ContextPacks, model routing, an approval-gated IDE, long-running refinement, and UniBrain execution graphs.

## GitHub launch / Discussion

### Title

SharedBrain is now open source — help build an AI workspace that remembers, continues, and proves its work

### Body

I am Pedro, a solo builder working on a problem that kept repeating in every AI tool I used: the work disappears.

We explain the same repository again. We paste the same decisions into another chat. Context windows fill with repetition. Agents produce something that is almost right, but we still need to reconstruct what they read, changed, tested, and concluded.

SharedBrain is my attempt to make continuity part of the system.

It is a Windows-first, local-first AI workspace with:

- persistent, versioned Markdown memory;
- ContextPacks that select relevant evidence instead of replaying the entire history;
- a native chat that can use local models, cloud providers, or an application-level MOE router;
- an IDE workspace for reading, searching, and proposing diffs;
- human approval before patches, terminals, permissions, deletion, or production actions;
- long-running ImprovementCampaigns with specialists, QA, and review;
- UniBrain, a live graph from request and context to jobs, verification, receipts, and results;
- explicit CPU/GPU/RAM/battery/temperature limits for useful work.

The project is an alpha. It is not a finished cloud service, and SBR is not a transferable token. Private memory, credentials, captured conversations, and the BSL VoiceTree source are not part of the public repository.

I am opening the code because a system that remembers projects and executes tools should be inspectable. Users should be able to see what context was selected, what left the machine, what an agent was allowed to do, and how a result was verified.

I am especially looking for contributors interested in:

- WinUI and accessibility;
- local inference and model benchmarking;
- context retrieval and evaluation;
- safe agent/tool contracts;
- privacy and redaction;
- Supabase/Postgres RLS;
- graph visualization;
- documentation and reproducible fixtures.

Repository: https://github.com/GodSeason/sharedbrain

If the problem resonates, tell me where your AI workflow loses continuity today. Issues, critiques, benchmarks, and pull requests are welcome.

## Reddit post — English

### Title

I open-sourced SharedBrain: a local-first AI workspace for persistent context, auditable agents, and long-running refinement

### Body

I’m a solo developer, and I built SharedBrain because I was tired of rebuilding the same mental context every time I changed chats, models, or coding tools.

The pain was not only token cost. It was the feeling that useful work had no continuity:

- decisions disappeared between sessions;
- long histories became noisy;
- agents produced “almost right” work without a reliable trail;
- local models were private but disconnected from the rest of the workflow;
- cloud models were capable but made it hard to understand exactly what context was sent;
- long tasks ended when the chat ended.

SharedBrain tries to connect those pieces:

- versioned Markdown memory;
- ContextPacks with relevance and quality checks;
- native chat with local models, cloud BYOK, and an app-level MOE router;
- an approval-gated repository workspace;
- campaigns that keep refining with architecture, implementation, QA, security, performance, and review roles;
- a UniBrain graph showing request → context → job → verification → result;
- reproducible work receipts and explicit resource limits.

This is an alpha, not a polished promise. The cloud control plane is not enabled by default, mobile is experimental, the Windows installer is not signed yet, and the SBR ledger is locked/non-transferable.

I published a clean Apache-2.0 snapshot. It excludes my private project history, captures, secrets, binaries, and the VoiceTree BSL source.

Repository: https://github.com/GodSeason/sharedbrain

I’d value hard feedback from people working on local LLMs, agent safety, IDE tooling, retrieval/context evaluation, WinUI, and self-hosted systems. What would make a persistent AI workspace genuinely useful to you?

## Reddit post — Português

### Título

Abri o código do SharedBrain: um workspace local de IA com memória persistente, contexto auditável e refinamento de longo prazo

### Corpo

Sou uma pessoa construindo o SharedBrain e decidi abrir o núcleo do projeto.

Ele nasceu de uma frustração simples: todo trabalho com IA parece recomeçar. A gente explica o projeto de novo, perde decisões entre chats, enche a janela de contexto com repetição e recebe respostas “quase certas” que ainda exigem reconstruir tudo manualmente.

O SharedBrain tenta transformar continuidade em infraestrutura:

- memória Markdown versionada;
- ContextPacks que escolhem apenas o contexto relevante e comparam a qualidade com o histórico completo;
- chat próprio com modelos locais, cloud BYOK e roteamento MOE no nível da aplicação;
- workspace estilo IDE para ler, buscar e propor diffs;
- aprovação humana antes de patch, terminal, permissões, exclusão ou produção;
- campanhas longas com arquitetura, implementação, QA, segurança, performance e revisão;
- UniBrain para visualizar requisição, contexto, job, verificação e resultado;
- limites explícitos de CPU, GPU, RAM, bateria e temperatura.

O projeto está em alpha. O núcleo cloud ainda não vem ativado, mobile é experimental, o instalador ainda não é assinado e o ledger SBR continua bloqueado e não transferível.

O repositório público é um snapshot Apache-2.0 limpo: não contém meu histórico privado, conversas capturadas, credenciais, binários ou o código BSL do VoiceTree.

Repositório: https://github.com/GodSeason/sharedbrain

Quero formar uma comunidade com pessoas interessadas em modelos locais, contexto/retrieval, segurança de agentes, IDEs, WinUI, Supabase/RLS, grafos e documentação. Críticas técnicas são tão bem-vindas quanto código.

Onde o seu fluxo atual com IA mais perde contexto ou continuidade?
