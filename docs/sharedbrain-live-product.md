# SharedBrain — Produto local real

## Resultado

O aplicativo nativo possui dois estados simples:

1. **Pronto para ativar** — nenhum workspace foi indexado e o worker ainda não
   aceita jobs do núcleo cloud.
2. **Worker conectado** — este PC está vinculado ao núcleo cloud, o contexto
   autorizado foi compilado e a memória local está disponível para jobs úteis.

## Limites de dados

O consentimento atual autoriza:

- métricas básicas do computador;
- metadados e texto do workspace explicitamente autorizado;
- compute local limitado a tarefas úteis conhecidas.

Não autoriza:

- histórico do navegador;
- cookies, credenciais, tokens ou chaves;
- arquivos `.env`;
- dados financeiros;
- coleta fora do workspace;
- compute oculto.

O usuário pode desativar novas sincronizações. A memória existente permanece
local e auditável até uma operação de remoção separada.

## Arquitetura

- **WinUI 3**: interface nativa, temas claro/escuro e navegação Fluent.
- **RPC local**: JSON por `stdin/stdout`; nenhuma porta é necessária para o
  funcionamento principal.
- **LivePlatform**: consentimento, inventário, memória, contexto, nós, jobs,
  verificação e atividade.
- **FileStore**: estado em `.sharedbrain-live/state.json`, com lock e gravação
  atômica.
- **EventBus**: trilha append-only em `.sharedbrain-live/events.jsonl`.
- **Agente de worker**: vínculo autorizado, token DPAPI, heartbeat, claim de
  jobs e submissão de resultados. O fluxo de produto é cloud-first.
- **Control plane cloud**: Supabase/Auth/Postgres/RLS/Realtime/Storage é o
  caminho de produção; o núcleo local permanece autoridade dos dados privados.

## Fluxo de trabalho útil

Na conexão, o worker:

1. registra consentimento versionado;
2. registra este computador como worker autorizado;
3. percorre arquivos textuais autorizados;
4. exclui caminhos e nomes sensíveis;
5. redige padrões de segredo no conteúdo;
6. cria snapshot por hash;
7. deriva fatos, decisões, resumos e evidências;
8. compila um `ContextPack`;
9. registra job, resultado e verificação independentes.

O núcleo cloud solicita inicialmente um `capability_probe`. A entrega só é
aceita quando CPU, RAM e plataforma são reproduzíveis.

## Evidências públicas

Fixtures sintéticas verificam:

- indexação restrita ao workspace autorizado;
- exclusão e redação de caminhos sensíveis;
- snapshots e memória versionada;
- ContextPack com qualidade igual ou superior ao baseline do teste;
- jobs, resultados, verificações e recibos rastreáveis;
- rejeição de trabalho fraudulento ou não reproduzível.

Economia de tokens e desempenho variam por projeto, modelo, runtime e hardware.
As métricas mostradas pelo aplicativo são estimativas locais, não garantias.
