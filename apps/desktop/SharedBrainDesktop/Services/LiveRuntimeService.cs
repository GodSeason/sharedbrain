using System.Diagnostics;
using System.Text.Json;
using System.Text;
using SharedBrainDesktop.Models;

namespace SharedBrainDesktop.Services;

public sealed class LiveRuntimeService : IDisposable
{
    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly JsonSerializerOptions _jsonOptions = new()
    {
        PropertyNameCaseInsensitive = true
    };
    private Process? _ownedProcess;
    private Process? _networkProcess;
    private Process? _nodeProcess;
    private long _requestId;

    public string RuntimeRoot { get; } = FindRuntimeRoot();
    public string WorkspaceRoot { get; } = FindWorkspaceRoot();
    public string Endpoint => "Canal local privado";
    public bool OwnsProcess => _ownedProcess is { HasExited: false };
    public bool IsNodeConnected => _nodeProcess is { HasExited: false };
    public string NodeCoordinatorUrl { get; private set; } = "";

    public async Task<LiveHealth> EnsureStartedAsync(
        CancellationToken cancellationToken = default)
    {
        if (_ownedProcess is not { HasExited: false })
        {
            _ownedProcess?.Dispose();
            var startInfo = CreateStartInfo("apps/live/rpc.mjs");
            startInfo.RedirectStandardInput = true;
            startInfo.RedirectStandardOutput = true;
            _ownedProcess = Process.Start(startInfo)
                ?? throw new InvalidOperationException(
                    "Não foi possível iniciar o núcleo local do SharedBrain.");
        }
        return await InvokeCoreAsync<LiveHealth>(
            "health", new { }, cancellationToken);
    }

    public async Task<T> InvokeAsync<T>(
        string method,
        object? parameters = null,
        CancellationToken cancellationToken = default)
    {
        await EnsureStartedAsync(cancellationToken);
        return await InvokeCoreAsync<T>(
            method,
            parameters ?? new { },
            cancellationToken);
    }

    public async Task EnableNetworkAsync(
        CancellationToken cancellationToken = default)
    {
        await InvokeAsync<LiveProfile>(
            "network.enable", new { }, cancellationToken);
        if (_networkProcess is { HasExited: false }) return;

        try
        {
            var startInfo = CreateStartInfo("apps/live/server.mjs");
            startInfo.Environment.Remove("SHAREDBRAIN_LIVE_PIPE");
            startInfo.Environment["SHAREDBRAIN_LIVE_HOST"] = "0.0.0.0";
            startInfo.Environment["SHAREDBRAIN_LIVE_PORT"] = "8792";
            startInfo.Environment["SHAREDBRAIN_LIVE_NETWORK_PORT"] = "8792";
            _networkProcess = Process.Start(startInfo)
                ?? throw new InvalidOperationException(
                    "Não foi possível abrir o canal de jobs.");
            await Task.Delay(400, cancellationToken);
            if (_networkProcess.HasExited)
            {
                var error = await _networkProcess.StandardError.ReadToEndAsync(
                    cancellationToken);
                throw new InvalidOperationException(
                    $"O canal de jobs não iniciou. {error}".Trim());
            }
        }
        catch
        {
            await InvokeAsync<LiveProfile>(
                "network.disable", new { }, cancellationToken);
            throw;
        }
    }

    public async Task ConnectToCoreAsync(
        string coordinatorUrl,
        string pairingCode,
        string workspace,
        string nodeName,
        CancellationToken cancellationToken = default)
    {
        if (!Uri.TryCreate(coordinatorUrl, UriKind.Absolute, out var coordinator) ||
            coordinator.Scheme is not ("http" or "https") ||
            string.IsNullOrWhiteSpace(coordinator.Host))
        {
            throw new ArgumentException(
                "Informe um endereço válido, como http://192.168.1.20:8792.");
        }
        if (pairingCode.Length != 6 || pairingCode.Any(character => !char.IsDigit(character)))
        {
            throw new ArgumentException("O código de uso único deve ter 6 dígitos.");
        }
        if (!Directory.Exists(workspace))
        {
            throw new DirectoryNotFoundException(
                $"A pasta autorizada não existe: {workspace}");
        }

        await StartNodeAgentAsync(
            [
                "--core", coordinatorUrl.TrimEnd('/'),
                "--pairing", pairingCode,
                "--workspace", Path.GetFullPath(workspace),
                "--name", string.IsNullOrWhiteSpace(nodeName)
                    ? Environment.MachineName
                    : nodeName.Trim()
            ],
            coordinatorUrl.TrimEnd('/'),
            cancellationToken);
    }

    public async Task<bool> TryResumeNodeConnectionAsync(
        CancellationToken cancellationToken = default)
    {
        var identityPath = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "SharedBrainNode",
            "state.json");
        if (!File.Exists(identityPath)) return false;
        try
        {
            await StartNodeAgentAsync([], "Núcleo salvo", cancellationToken);
            return true;
        }
        catch
        {
            StopNodeAgent();
            return false;
        }
    }

    public void StopNodeAgent()
    {
        if (_nodeProcess is { HasExited: false })
        {
            try { _nodeProcess.Kill(entireProcessTree: true); } catch { }
        }
        _nodeProcess?.Dispose();
        _nodeProcess = null;
        NodeCoordinatorUrl = "";
    }

    private async Task StartNodeAgentAsync(
        IReadOnlyList<string> arguments,
        string coordinatorUrl,
        CancellationToken cancellationToken)
    {
        if (_nodeProcess is { HasExited: false }) return;
        StopNodeAgent();

        var startInfo = CreateStartInfo("apps/node-agent/agent.mjs");
        foreach (var argument in arguments)
        {
            startInfo.ArgumentList.Add(argument);
        }
        _nodeProcess = Process.Start(startInfo)
            ?? throw new InvalidOperationException(
                "Não foi possível iniciar o agente deste computador.");

        using var startupTimeout = CancellationTokenSource.CreateLinkedTokenSource(
            cancellationToken);
        startupTimeout.CancelAfter(TimeSpan.FromSeconds(15));
        try
        {
            while (true)
            {
                var line = await _nodeProcess.StandardOutput.ReadLineAsync(
                    startupTimeout.Token);
                if (line is null)
                {
                    var error = await _nodeProcess.StandardError.ReadToEndAsync(
                        cancellationToken);
                    throw new InvalidOperationException(
                        string.IsNullOrWhiteSpace(error)
                            ? "O agente encerrou antes de concluir a conexão."
                            : error.Trim());
                }
                if (line.Contains("SharedBrain conectado", StringComparison.OrdinalIgnoreCase))
                {
                    NodeCoordinatorUrl = coordinatorUrl;
                    return;
                }
            }
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            StopNodeAgent();
            throw new TimeoutException(
                "O núcleo cloud não respondeu ao vínculo do worker em 15 segundos.");
        }
        catch
        {
            StopNodeAgent();
            throw;
        }
    }

    private async Task<T> InvokeCoreAsync<T>(
        string method,
        object parameters,
        CancellationToken cancellationToken)
    {
        await _gate.WaitAsync(cancellationToken);
        try
        {
            if (_ownedProcess is not { HasExited: false })
                throw new InvalidOperationException("O núcleo local não está em execução.");

            var id = Interlocked.Increment(ref _requestId);
            var request = JsonSerializer.Serialize(
                new { id, method, @params = parameters },
                _jsonOptions);
            await _ownedProcess.StandardInput.WriteLineAsync(
                request.AsMemory(),
                cancellationToken);
            await _ownedProcess.StandardInput.FlushAsync(cancellationToken);

            var responseLine = await _ownedProcess.StandardOutput.ReadLineAsync(
                cancellationToken);
            if (string.IsNullOrWhiteSpace(responseLine))
            {
                var error = await _ownedProcess.StandardError.ReadToEndAsync(
                    cancellationToken);
                throw new InvalidOperationException(
                    $"O núcleo local encerrou sem responder. {error}".Trim());
            }

            using var document = JsonDocument.Parse(responseLine);
            var root = document.RootElement;
            if (!root.GetProperty("ok").GetBoolean())
            {
                throw new InvalidOperationException(
                    root.TryGetProperty("error", out var error)
                        ? error.GetString()
                        : "Falha desconhecida no núcleo local.");
            }
            return root.GetProperty("result").Deserialize<T>(_jsonOptions)
                ?? throw new InvalidOperationException(
                    "O núcleo local retornou uma resposta vazia.");
        }
        finally
        {
            _gate.Release();
        }
    }

    private ProcessStartInfo CreateStartInfo(string script)
    {
        var startInfo = new ProcessStartInfo
        {
            FileName = FindNodePath(),
            WorkingDirectory = RuntimeRoot,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true
        };
        startInfo.ArgumentList.Add(script);
        var utf8WithoutBom = new UTF8Encoding(encoderShouldEmitUTF8Identifier: false);
        startInfo.StandardInputEncoding = utf8WithoutBom;
        startInfo.StandardOutputEncoding = utf8WithoutBom;
        startInfo.StandardErrorEncoding = utf8WithoutBom;
        startInfo.Environment["SHAREDBRAIN_LIVE_WORKSPACE_ROOT"] = WorkspaceRoot;
        startInfo.Environment["SHAREDBRAIN_LIVE_PORT"] = "8791";
        return startInfo;
    }

    private static string FindRuntimeRoot()
    {
        var configured = Environment.GetEnvironmentVariable("SHAREDBRAIN_RUNTIME_ROOT");
        if (!string.IsNullOrWhiteSpace(configured) &&
            File.Exists(Path.Combine(configured, "apps", "live", "rpc.mjs")))
            return configured;

        var current = new DirectoryInfo(AppContext.BaseDirectory);
        for (var level = 0; level < 14 && current is not null; level++, current = current.Parent)
        {
            if (File.Exists(Path.Combine(current.FullName, "package.json")) &&
                File.Exists(Path.Combine(current.FullName, "apps", "live", "rpc.mjs")))
                return current.FullName;
        }

        throw new DirectoryNotFoundException(
            "Não foi possível localizar o runtime do SharedBrain.");
    }

    private static string FindWorkspaceRoot()
    {
        var configured = Environment.GetEnvironmentVariable(
            "SHAREDBRAIN_LIVE_WORKSPACE_ROOT");
        if (!string.IsNullOrWhiteSpace(configured) && Directory.Exists(configured))
            return configured;

        return FindRuntimeRoot();
    }

    private static string FindNodePath()
    {
        var configured = Environment.GetEnvironmentVariable("SHAREDBRAIN_NODE_PATH");
        if (!string.IsNullOrWhiteSpace(configured) && File.Exists(configured))
            return configured;

        var localRuntime = Path.Combine(
            AppContext.BaseDirectory,
            "runtime",
            "sharedbrain-local.exe");
        if (File.Exists(localRuntime)) return localRuntime;

        var bundled = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
            ".cache", "codex-runtimes", "codex-primary-runtime",
            "dependencies", "node", "bin", "node.exe");
        if (File.Exists(bundled))
        {
            Directory.CreateDirectory(Path.GetDirectoryName(localRuntime)!);
            File.Copy(bundled, localRuntime, overwrite: true);
            return localRuntime;
        }
        return "node.exe";
    }

    public void Dispose()
    {
        StopNodeAgent();
        _gate.Dispose();
        foreach (var process in new[] { _networkProcess, _ownedProcess })
        {
            if (process is { HasExited: false })
            {
                try { process.Kill(entireProcessTree: true); } catch { }
            }
            process?.Dispose();
        }
    }
}
