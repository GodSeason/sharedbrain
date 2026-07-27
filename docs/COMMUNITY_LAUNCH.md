# SharedBrain community launch copy

These drafts are ready for the public repository. Adapt the opening sentence to each community and avoid posting the same wording repeatedly.

## GitHub repository description

Experimental open-source infrastructure for persistent AI, auditable agents, distributed useful work, and a future decentralized intelligence economy. Seeking contributors.

## GitHub launch / Discussion

### Title

SharedBrain is not finished — I am looking for founding contributors to build decentralized AI infrastructure

### Body

This is not a finished-product launch. I am opening an unfinished alpha early because I do not want SharedBrain to be designed behind closed doors.

I am Pedro, a solo builder looking for developers, researchers, designers, infrastructure people, and constructive critics who want to help turn an ambitious prototype into dependable open infrastructure.

The project started from a problem that kept repeating in every AI tool I used: the work disappears, while intelligence becomes increasingly concentrated.

We explain the same repository again. We paste the same decisions into another chat. Context windows fill with repetition. Agents produce something that is almost right, but we still need to reconstruct what they read, changed, tested, and concluded.

At the same time, a small number of platforms increasingly control the models, compute, interfaces, user context, and economics of AI. Switching providers often means losing continuity. Running locally protects privacy, but usually leaves the model isolated from the rest of the workflow.

SharedBrain is my attempt to make continuity, ownership, and verifiable contribution part of the infrastructure.

The thesis is simple:

- people and organizations should own their memory and decide what can leave their machine;
- models should be interchangeable specialists, not permanent owners of the user relationship;
- useful AI work should be traceable from context to result;
- idle compute should be able to contribute to bounded, reproducible jobs;
- contributors should eventually be rewarded for accepted useful work, not for collecting more personal data or generating meaningless hashes.

The current public alpha already provides foundations that contributors can run, inspect, test, and challenge:

- persistent, versioned Markdown memory;
- ContextPacks that select relevant evidence instead of replaying the entire history;
- a native chat that can use local models, cloud providers, or an application-level MOE router;
- an IDE workspace for reading, searching, and proposing diffs;
- human approval before patches, terminals, permissions, deletion, or production actions;
- long-running ImprovementCampaigns with specialists, QA, and review;
- UniBrain, a live graph from request and context to jobs, verification, receipts, and results;
- explicit CPU/GPU/RAM/battery/temperature limits for useful work;
- the foundations of Proof of Useful Work: bounded jobs, reproducible WorkReceipts, independent verification, and an auditable reward ledger.

But the project is far from complete. Some of the most important work is still open:

- evaluate whether ContextPacks preserve quality while actually reducing repeated context;
- harden isolation for tools, patches, terminals, worktrees, and local model runtimes;
- build a dependable cloud control plane without turning private memory into centralized surveillance;
- design and test distributed scheduling, fraud resistance, independent verification, and node reputation;
- improve the Windows experience, accessibility, installer signing, recovery, and observability;
- define realistic Android and iOS participation within official operating-system limits;
- simulate and audit the Proof of Useful Work mechanism before any transferable economic layer;
- document the architecture, create reproducible fixtures, and decide which protocols should become stable public contracts.

The long-term direction is a decentralized intelligence economy: user-controlled nodes receive jobs compatible with their resources, specialists refine results, validators reproduce the work, and accepted contributions can be accounted for transparently. The goal is not to replace one AI monopoly with another platform or with speculative token mining. It is to build an open market for useful, verifiable intelligence while keeping private context under user control.

Cryptography is intended to be the trust layer of that network, not an excuse to place private memory on a blockchain. The current alpha already uses SHA-256 digests to bind context, snapshots, inputs, outputs, artifacts, and receipts; hashes node credentials before storage; and protects local BYOK credentials with Windows DPAPI. What it does **not** yet have is equally important: WorkReceipts are not yet signed by independent node keys, validator attestations are not yet portable credentials, and there is no production consensus or public settlement network.

The protocol direction includes public-key identities for users, devices, agents, and validators; signed WorkReceipts; key rotation and revocation; tamper-evident campaign commitments; independently signed verification attestations; and selective disclosure so a node can prove authorization or reputation without exposing private context. Raw prompts, files, memories, and company data should never be published on-chain. A future ledger would receive only minimal commitments, proofs, receipt identifiers, and settlement data.

SharedBrain also draws from the concepts commonly described as Web4 and Web5, while treating them as architectural directions rather than official version numbers for the Web:

- the Web4 direction contributes ambient and agentic intelligence across desktop, mobile, cloud, models, and user-controlled devices;
- the Web5 direction contributes user-owned identity and data, portable authorization, decentralized identifiers, verifiable credentials, and personal data nodes;
- SharedBrain connects both ideas through a local-first memory authority, interchangeable AI specialists, cryptographically attributable work, and an open useful-work economy.

The original TBD Web5 effort was wound down in 2024, so SharedBrain will not depend on an abandoned product stack or claim Web5 compliance. The project can instead evaluate maintained open standards such as W3C Decentralized Identifiers and Verifiable Credentials, while developing its own protocols openly and through reproducible tests.

Some of the most durable decentralized protocols did not begin as finished mass-market products. They began with a clearly stated coordination problem, public rules, inspectable code, a genesis record, and independent nodes capable of validating the same history without trusting one operator.

SharedBrain follows that method, not any promise of financial outcome. The project must publish the problem and the verification rules before activating an economy. The code must be inspectable before the network asks for trust. The community should help challenge the protocol before a public genesis block exists.

Traditional proof systems made it expensive to create history and comparatively cheap for others to verify it. SharedBrain is investigating a harder question: how can heterogeneous AI work be reproduced, challenged, ordered, and rewarded without allowing subjective claims to become arbitrary issuance?

The proposed SharedBrain blockchain would therefore separate **consensus work** from **useful work**. A consensus layer would order blocks and prevent conflicting reward claims. Proof of Useful Work would determine which jobs and participants are eligible for rewards only after reproducible verification. Each accepted job would produce a signed WorkReceipt containing commitments to the authorized context, job specification, code/model/runtime, input, output, resource cost, and verification result. Receipts would be grouped under Merkle roots in blocks linked by the previous block hash. Randomly selected validators would reproduce complete jobs or deterministic challenges and sign their attestations.

The current prototype is much smaller: it creates immutable local reward records, links reward blocks through the previous block hash, and refuses to issue a block subsidy when there is no accepted useful-work receipt. It does not yet implement peer-to-peer consensus, Merkle commitments, node signatures, fork choice, or a transferable asset.

The rollout must follow protocol maturity rather than marketing: local append-only ledger; public receipt and block specification; cryptographic identities and signed receipts; adversarial devnet; multi-operator testnet; technical and economic audits; and only then a possible permissionless network. No useful receipts means no useful-work issuance. Supply rules, reward splits, fork choice, Sybil resistance, and any lightweight PoW or alternative ordering mechanism remain research proposals until tested in public.

That economic layer is not live today. SharedBrain is an experimental developer alpha, not a finished cloud service or a production network. SBR is a locked, non-transferable development ledger; there is no token sale, investment promise, or production permissionless network. Private memory, credentials, captured conversations, and the BSL VoiceTree source are not part of the public repository.

I am opening the code because a system that remembers projects and executes tools should be inspectable. Users should be able to see what context was selected, what left the machine, what an agent was allowed to do, and how a result was verified.

You do not need to agree with every current decision. I am especially looking for founding contributors willing to test assumptions, reject weak designs, propose better protocols, and work in public across:

- WinUI and accessibility;
- local inference and model benchmarking;
- context retrieval and evaluation;
- safe agent/tool contracts;
- privacy and redaction;
- Supabase/Postgres RLS;
- distributed scheduling and reproducible verification;
- mechanism design for Proof of Useful Work;
- applied cryptography, decentralized identity, key lifecycle, and privacy-preserving proofs;
- graph visualization;
- documentation and reproducible fixtures.

Repository: https://github.com/GodSeason/sharedbrain

If you believe AI should be more persistent, inspectable, user-owned, and economically open, this is an invitation to help build it — not an invitation to buy anything. Start by reading the architecture, running the tests, opening a critical issue, proposing an experiment, or choosing one roadmap problem to investigate.

Tell me where your workflow loses continuity today and what evidence you would require before trusting a decentralized useful-work network. Issues, critiques, benchmarks, research, design proposals, and pull requests are welcome.

## Reddit post — English

### Title

I am not launching a coin. I am opening the rules before the first public block — looking for SharedBrain contributors

### Body

This is not a product launch, token launch, or claim that the system is ready. I am a solo developer opening an unfinished alpha because I want its architecture to be challenged and developed in public.

**TL;DR:** SharedBrain is an unfinished open-source, local-first AI system for persistent context, auditable agents, and verifiable useful work. The economic network is not live. I am looking for people who want to help define, test, and attack the protocol before any public genesis block or transferable asset exists.

I’m looking for contributors interested in local AI, agents, IDE tooling, privacy, distributed systems, and mechanism design.

I started SharedBrain because I was tired of rebuilding the same mental context every time I changed chats, models, or coding tools — while more of the AI stack became concentrated behind a few platforms.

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

There is a lot left to build: context-quality evaluation, stronger tool isolation, a privacy-preserving control plane, distributed scheduling, adversarial verification, node reputation, mobile constraints, installer signing, recovery, observability, documentation, and serious economic simulation.

The long-term idea is a decentralized intelligence economy: useful compute and specialist work can be measured, verified, and rewarded without paying for surveillance, data volume, or meaningless hashing. Private raw context should remain local; the network should receive only authorized jobs, hashes, receipts, and permitted artifacts.

Cryptography is meant to make that cooperation independently verifiable, not to put private memory on-chain. Today the alpha uses SHA-256 digests for context, snapshots, inputs, outputs, artifacts, and receipts; hashes node credentials before storage; and protects local BYOK secrets with Windows DPAPI. It does not yet provide independently signed WorkReceipts, portable validator attestations, production consensus, or public settlement.

The protocol direction includes public-key identities for users, devices, agents, and validators; signed receipts; key rotation and revocation; tamper-evident campaign commitments; and selective disclosure. A future public ledger should receive only minimal hashes, proofs, receipt identifiers, and settlement data — never raw prompts, memories, files, or company data.

SharedBrain also borrows ideas commonly called Web4 and Web5. I use those names as conceptual directions, not as formal Web standards. Web4 points toward ambient and agentic intelligence connecting physical devices, applications, models, and digital environments. Web5 points toward user-owned identity and data through ideas such as decentralized identifiers, verifiable credentials, and personal data nodes.

The original TBD Web5 effort was wound down in 2024, so the project will not pretend that stack is an active standard or claim compliance. The goal is to study maintained standards such as W3C DIDs and Verifiable Credentials, then build the SharedBrain protocols transparently through specifications, threat models, and reproducible tests.

The development strategy borrows from an important pattern in decentralized systems without invoking a promise of price or adoption. Start with a public problem. Publish the protocol and code. Establish a genesis history only after independent participants can validate the same rules. Let the network earn trust through verification rather than branding.

SharedBrain is exploring a more difficult question than ordering uniform transactions: can independent nodes verify heterogeneous AI work well enough to create an open market for useful computation?

The proposed chain separates consensus from useful work. The consensus layer orders blocks and prevents conflicting reward claims. Proof of Useful Work determines reward eligibility only after verification. A worker signs a WorkReceipt committing to the authorized context, job specification, code/model/runtime, input, output, cost, and result. Validators reproduce full jobs or deterministic challenges and sign attestations. Accepted receipts are aggregated into Merkle roots inside blocks linked to the previous block hash.

The current prototype is only a local foundation: it creates immutable reward records, links reward blocks through the previous block hash, and issues no block subsidy without an accepted useful-work receipt. It does not yet have peer-to-peer consensus, Merkle commitments, node signatures, fork choice, or a transferable asset.

The intended sequence is: local append-only ledger → public receipt/block specification → public-key identities and signed receipts → adversarial devnet → multi-operator testnet → security and economic audits → possible permissionless network. A block without accepted useful work would not issue a useful-work subsidy. Supply, reward distribution, fork choice, Sybil resistance, and the ordering mechanism remain proposals until the network survives open testing.

This is an experimental developer alpha, not a polished promise. The cloud control plane is not enabled by default, mobile is experimental, the Windows installer is not signed yet, and the SBR ledger is locked/non-transferable. There is no token sale or investment promise.

I published a clean Apache-2.0 snapshot. It excludes my private project history, captures, secrets, binaries, and the VoiceTree BSL source.

Repository: https://github.com/GodSeason/sharedbrain

I am not looking only for approval. I’d value hard feedback, failed experiments, benchmarks, architecture proposals, documentation, issues, and code from people working on local LLMs, agent safety, IDE tooling, retrieval/context evaluation, distributed systems, mechanism design, and self-hosted infrastructure.

If you want to help shape the project before its contracts and assumptions harden, read the repository and tell me: what would make a decentralized useful-work network technically credible rather than another crypto narrative?

Conceptual references:

- Web5 overview discussed by LCX: https://lcx.com/en/introduction-to-web-5-0
- W3C Decentralized Identifiers: https://www.w3.org/TR/did-core/
- W3C Verifiable Credentials 2.0: https://www.w3.org/TR/vc-data-model-2.0/
- European Commission Web4 direction: https://digital-strategy.ec.europa.eu/en/policies/virtual-worlds

## Reddit post — Português

### Título

Não estou lançando uma moeda. Estou abrindo as regras antes do primeiro bloco — procuro colaboradores para o SharedBrain

### Corpo

Isto não é o lançamento de um produto pronto nem de um token. Sou uma pessoa construindo o SharedBrain e decidi abrir o alpha ainda incompleto porque não quero definir sozinho, a portas fechadas, a arquitetura de uma infraestrutura que pretende ser aberta.

**Resumo:** o SharedBrain é um sistema open source ainda incompleto de IA local, memória persistente, agentes auditáveis e trabalho útil verificável. A rede econômica não está ativa. Estou procurando pessoas para definir, testar e atacar o protocolo antes de qualquer bloco gênese público ou ativo transferível.

Estou procurando desenvolvedores, pesquisadores, designers, pessoas de infraestrutura e críticos construtivos que queiram testar as ideias, apontar erros e desenvolver o projeto em público.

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

Mas ainda falta muito para o SharedBrain estar pronto:

- medir se os ContextPacks preservam qualidade enquanto realmente economizam contexto;
- endurecer o isolamento de ferramentas, patches, terminais, worktrees e modelos locais;
- construir um núcleo cloud confiável sem centralizar a memória privada dos usuários;
- desenvolver scheduler distribuído, resistência a fraude, verificadores independentes e reputação dos nós;
- melhorar UX, acessibilidade, recuperação, observabilidade e assinatura do instalador;
- validar os limites reais de participação no Android e iOS;
- simular e auditar o Proof of Useful Work antes de qualquer camada econômica transferível;
- transformar decisões experimentais em contratos públicos, documentação e testes reproduzíveis.

A direção de longo prazo é uma economia descentralizada de inteligência. Máquinas controladas pelos próprios usuários recebem apenas jobs compatíveis com seus recursos e permissões. Especialistas refinam resultados, verificadores reproduzem o trabalho e contribuições realmente aceitas podem ser contabilizadas de forma transparente.

Não quero trocar o monopólio de algumas plataformas por outro monopólio disfarçado de token. A recompensa deve vir de trabalho útil, qualidade, eficiência e reprodutibilidade — nunca do volume de dados pessoais coletados ou de processamento desperdiçado sem finalidade.

Criptografia é um núcleo dessa proposta, mas não para colocar a memória privada das pessoas em uma blockchain. Ela deve permitir que participantes que não se conhecem verifiquem identidades, autorizações, integridade e autoria do trabalho sem depender cegamente de uma autoridade central.

O alpha atual já usa hashes SHA-256 para vincular contexto, snapshots, entradas, saídas, artefatos e recibos; armazena credenciais dos nós na forma de hash; e protege chaves BYOK locais com o DPAPI do Windows. Também é importante dizer o que ainda não existe: os WorkReceipts ainda não são assinados por chaves independentes dos nós, as verificações não são credenciais portáteis e ainda não há consenso ou liquidação pública em produção.

A direção de protocolo inclui identidades de chave pública para pessoas, dispositivos, agentes e verificadores; WorkReceipts assinados; rotação e revogação de chaves; compromissos criptográficos para campanhas; atestações independentes de verificação; e divulgação seletiva, para provar autorização ou reputação sem revelar o contexto privado. Prompts, memórias, arquivos e dados empresariais não devem ser publicados on-chain. Uma futura rede pública receberia apenas compromissos mínimos, provas, identificadores de recibos e dados de liquidação.

O SharedBrain também agrega ideias normalmente chamadas de Web4 e Web5, mas trata esses nomes como direções conceituais, não como versões oficiais ou um padrão único da internet:

- Web4 contribui com a ideia de inteligência ambiente e agentes conectando computadores, celulares, aplicações, modelos e ambientes físicos e digitais;
- Web5 contribui com propriedade da identidade e dos dados, autorização portável, identificadores descentralizados, credenciais verificáveis e nós pessoais de dados;
- o SharedBrain tenta conectar essas duas visões por meio de memória local sob autoridade do usuário, especialistas de IA substituíveis, trabalho atribuível criptograficamente e uma economia aberta de trabalho útil.

A iniciativa Web5 original da TBD foi encerrada em 2024. Por isso, o SharedBrain não vai depender de uma stack abandonada nem alegar conformidade com um padrão que não existe. O caminho mais sério é avaliar padrões mantidos, como Decentralized Identifiers e Verifiable Credentials da W3C, e desenvolver os protocolos próprios do SharedBrain publicamente, com especificações, modelos de ameaça e testes reproduzíveis.

Os protocolos descentralizados que conquistaram confiança não começaram necessariamente como produtos de massa prontos. Primeiro apresentaram um problema de coordenação, regras públicas, código auditável, um registro gênese e uma forma de participantes independentes verificarem o mesmo histórico sem confiar em uma única empresa.

Essa é a analogia de método do SharedBrain — não uma promessa de preço, valorização ou adoção.

A estratégia é publicar o problema antes de vender uma solução, abrir o código antes de pedir confiança e permitir que a comunidade critique as regras antes da criação de um bloco gênese público.

Sistemas anteriores tornaram caro produzir um histórico e relativamente barato verificá-lo. O SharedBrain parte de uma pergunta ainda mais difícil: como reproduzir, contestar, ordenar e recompensar trabalhos heterogêneos de IA sem transformar avaliações subjetivas em emissão arbitrária?

A blockchain proposta separa **consenso** de **trabalho útil**:

- a camada de consenso ordena os blocos e impede recibos conflitantes ou recompensa duplicada;
- o Proof of Useful Work define quais jobs e participantes podem receber recompensa, mas somente depois da verificação;
- cada worker assina um WorkReceipt contendo compromissos criptográficos do contexto autorizado, especificação do job, código/modelo/runtime, entrada, saída, custo e resultado;
- verificadores selecionados reproduzem o job completo ou desafios determinísticos e assinam suas atestações;
- recibos aceitos são agregados em árvores de Merkle;
- cada bloco referencia o hash do bloco anterior e inclui as raízes dos recibos, verificações e eventos de recompensa;
- nenhum prompt, memória, arquivo privado ou dado empresarial é colocado na blockchain.

O protótipo atual é apenas uma fundação local: cria registros imutáveis de recompensa, conecta blocos pelo hash do bloco anterior e não emite subsídio quando não existe WorkReceipt útil aceito. Ainda não implementa consenso peer-to-peer, raízes de Merkle, assinaturas próprias dos nós, escolha entre forks ou ativo transferível.

A sequência pretendida não começa com uma moeda negociável. Começa com engenharia:

1. ledger local append-only, que já existe como fundação;
2. especificação pública de WorkReceipt, verificação e bloco;
3. identidades de chave pública, assinaturas, rotação e revogação;
4. devnet adversarial com nós simulando fraude e divergência;
5. testnet operada por participantes independentes;
6. auditorias técnicas, econômicas e jurídicas;
7. somente depois, avaliação de uma rede permissionless e de transferibilidade.

Um bloco sem trabalho útil aceito não deveria emitir subsídio de trabalho útil. Supply, distribuição das recompensas, fork choice, resistência a Sybil e o uso de PoW leve ou outro mecanismo para ordenar blocos continuam sendo propostas de pesquisa, não regras definitivas.

A mensagem para a comunidade é simples: ninguém está sendo convidado a comprar uma rede pronta. O convite é para escrever, testar e atacar as regras antes do primeiro bloco público.

O bloco gênese do SharedBrain não deve simbolizar uma cotação. Deve registrar o início de um protocolo aberto. E o primeiro bloco útil deve representar algo concreto: um trabalho aceito, reproduzido e verificado por participantes independentes.

Primeiro vem a prova. Depois vem a economia.

Essa economia ainda não está ativa. O projeto é um alpha experimental para desenvolvedores, não uma rede de produção. O núcleo cloud não vem habilitado por padrão, mobile é experimental, o instalador ainda não é assinado e o ledger SBR continua bloqueado e não transferível. Não existe venda de token nem promessa de investimento.

O repositório público é um snapshot Apache-2.0 limpo: não contém meu histórico privado, conversas capturadas, credenciais, binários ou o código BSL do VoiceTree.

Repositório: https://github.com/GodSeason/sharedbrain

Quero formar uma comunidade que ajude a decidir o que o SharedBrain deve se tornar. Não é preciso concordar com todas as escolhas atuais. Procuro pessoas interessadas em modelos locais, contexto/retrieval, segurança de agentes, IDEs, WinUI, sistemas distribuídos, verificação reproduzível, desenho de incentivos, grafos e documentação. Críticas técnicas, experimentos que falharam e propostas de arquitetura são tão bem-vindos quanto código.

Se você também acredita que inteligência pode ser persistente, auditável, controlada pelo usuário e economicamente mais aberta, este é um convite para construir — não para comprar. Leia a arquitetura, rode os testes, abra uma issue crítica, proponha um experimento ou escolha um problema do roadmap.

Onde o seu fluxo atual mais perde contexto? E que provas uma rede de trabalho útil precisaria apresentar para conquistar sua confiança?

Referências conceituais:

- Introdução da LCX à Web5: https://lcx.com/en/introduction-to-web-5-0
- Decentralized Identifiers da W3C: https://www.w3.org/TR/did-core/
- Verifiable Credentials 2.0 da W3C: https://www.w3.org/TR/vc-data-model-2.0/
- Direção de Web4 da Comissão Europeia: https://digital-strategy.ec.europa.eu/en/policies/virtual-worlds
