# SharedBrain Mobile

Aplicativo .NET MAUI para Android e iOS.

- Android usa `ComputeForegroundService`: processamento contínuo exige serviço
  em primeiro plano e notificação visível.
- iOS registra `BGProcessingTask`: o sistema decide quando e por quanto tempo a
  janela de background existe.
- Tokens de pareamento ficam em `SecureStorage`.
- Conteúdo, nomes de arquivos e memória privada não entram em telemetria.

O código-fonte está pronto para restauração com workloads MAUI. Builds Android
exigem o workload Android; builds e assinatura iOS exigem macOS, Xcode e conta
Apple configurada.
