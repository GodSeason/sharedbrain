# SharedBrain — evolução completa

Data: 2026-06-25
Projeto imutável: `sharedbrain`

## Estado da entrega

- **confirmed**: o Context Engine prepara contexto relevante, mede tokens,
  compara qualidade com o histórico integral e expande o pacote quando
  necessário.
- **confirmed**: respostas visíveis e explicitamente autorizadas criam
  `ImprovementCampaign` com arquitetura, implementação, UX, DevOps, QA,
  segurança, performance e revisão conforme a demanda.
- **confirmed**: o scheduler considera classe do job, capacidade, confiança,
  carga, bateria, temperatura, latência, custo e sensibilidade.
- **confirmed**: resultados geram `WorkReceipt`, passam por reprodução e quórum,
  e fraude reduz reputação e recebe recompensa zero.
- **confirmed**: o ledger `SBR` implementa supply máximo de 21 milhões,
  recompensa inicial de 50, halving em 210 mil blocos, alvo de 10 minutos e
  divisão 85/10/5.
- **confirmed**: `SBR` não é transferível no produto atual, não possui conversão
  financeira habilitada e não
  emite subsídio sem trabalho útil aceito.
- **confirmed**: o aplicativo WinUI possui telas de campanhas, recursos,
  recibos, memória, mineração, auditoria, UniBrain e SBR.
- **confirmed**: a primeira experiência do aplicativo foi ajustada para conectar
  este PC ao núcleo cloud; a tela de jobs não oferece abertura de rede local e
  explica que o worker minera jobs/blocos solicitados pela nuvem.
- **confirmed**: a visualização nativa projeta núcleo, campanhas, nós, jobs,
  pacotes e recibos em planos de profundidade; nós não aparecem conectados
  diretamente entre si, porque se encontram nas tarefas, jobs e blocos.
- **confirmed**: a tela **UniBrain** deriva um grafo SharedBrain-only com
  aplicações autorizadas, sessões, requisições, dados, memórias, `ContextPack`,
  campanhas, tarefas/blocos, jobs, verificações, recibos e blocos SBR.
- **confirmed**: o repositório público não inclui o código BSL do VoiceTree.
  O Desktop usa o renderer nativo do UniBrain e funciona em modo fallback sem
  checkout externo. Uma integração legada pode ser configurada separadamente
  por desenvolvedores que aceitem a licença upstream.
- **confirmed**: a tela **Recursos** permite configurar CPU, GPU, RAM,
  temperatura, bateria e modo por nó; o scheduler respeita esses limites antes
  de atribuir jobs.
- **confirmed**: a fundação MAUI contém Android Foreground Service visível e
  iOS `BGProcessingTask`.
- **confirmed**: a telemetria aceita apenas versão, falha, desempenho e saúde;
  conteúdo, memória e nomes de arquivos não existem no schema.
- **proposed**: aplicar a migração Supabase em um branch de banco depois de
  aprovação humana e de informar o `project_id` remoto.
- **proposed**: assinar EXE e updates com certificado de code signing. Sem
  certificado, o manifesto mantém `automatic_install_allowed=false`.
- **proposed**: compilar e assinar os aplicativos móveis depois de instalar os
  workloads Android e usar um Mac com Xcode para iOS.

## Fluxo operacional

```mermaid
flowchart LR
    A["Chat autorizado"] --> B["Context Engine"]
    B --> C["ContextPack econômico"]
    A --> D["Resposta visível concluída"]
    D --> E["ImprovementCampaign"]
    E --> F["Gerente e especialistas"]
    F --> G["Scheduler de compute"]
    G --> H["Windows / Android / iOS / GPU"]
    H --> I["JobResult"]
    I --> J["Quórum e reprodução"]
    J -->|aceito| K["WorkReceipt"]
    J -->|rejeitado| L["Reputação reduzida; recompensa zero"]
    K --> M["Bloco SBR"]
    M --> N["Satisfação humana"]
    N -->|aceitar| O["Versão entregue e memória versionada"]
    N -->|reabrir ou elevar| E
```

## Limites de segurança e privacidade

1. A captura exige autorização e aceita somente prompts e respostas visíveis.
2. `.env*`, credenciais, cookies, chaves privadas e diretórios de dependências
   são excluídos da indexação.
3. Dados brutos permanecem locais; publicação global exige ação explícita.
4. Worktrees ficam em `.sharedbrain-live/worktrees`.
5. Produção, permissões, pagamentos, exclusões e controles de segurança exigem
   aprovação humana.
6. Android exige serviço em primeiro plano e notificação com ação de parada.
7. iOS usa apenas o app aberto ou janelas concedidas por `BGTaskScheduler`.
8. A camada econômica é um ledger SBR bloqueado para transferência.

## Supabase

A migração
`supabase/migrations/202606250001_sharedbrain_live_evolution.sql`:

- mantém RLS por membro de projeto;
- adiciona perfis, entregas de contexto, campanhas, recibos, verificadores,
  blocos, alocações, telemetria e canais de release;
- mantém Storage privado em `sharedbrain-artifacts`;
- adiciona tabelas operacionais ao Realtime;
- prepara `pgvector` em `memory_units`;
- impede telemetria com conteúdo, memória ou nomes de arquivo;
- impede transferibilidade das recompensas SBR até gate técnico, jurídico e
  regulatório.

Ela foi criada localmente, mas não aplicada a nenhum projeto remoto porque
migrações e controles de acesso exigem aprovação humana.

## Evidências locais

- `node --test`: suíte Node completa.
- `pnpm run check`: sintaxe dos serviços e módulos.
- `dotnet build -c Release`: aplicativo WinUI x64.
- `dist/SharedBrainDesktop-Portable.zip`: pacote portátil limpo, sem estado.
- `dist/SharedBrainSetup.exe`: instalador EXE local.
- `dist/release-manifest.json`: hashes SHA-256 e estado de assinatura.

O build móvel não é alegado como concluído: este computador não possui
workloads MAUI instalados, e iOS exige macOS/Xcode para build e assinatura.
