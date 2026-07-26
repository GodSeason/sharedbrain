using System.Net.Http.Json;
using System.Text.Json;

namespace SharedBrain.Mobile.Services;

public sealed class SharedBrainApi
{
    private readonly HttpClient _http = new();
    private readonly JsonSerializerOptions _json = new()
    {
        PropertyNameCaseInsensitive = true
    };

    public string CoordinatorUrl { get; private set; } = "";
    public string? NodeId { get; private set; }
    public string? NodeToken { get; private set; }

    public async Task ConnectAsync(string coordinatorUrl, string pairingCode)
    {
        CoordinatorUrl = coordinatorUrl.TrimEnd('/');
        var platform = DeviceInfo.Platform == DevicePlatform.Android ? "android" : "ios";
        var response = await _http.PostAsJsonAsync(
            $"{CoordinatorUrl}/api/live/nodes/enroll",
            new
            {
                pairing_code = pairingCode,
                fingerprint = $"{platform}:{DeviceInfo.Model}:{DeviceInfo.Name}",
                name = DeviceInfo.Name,
                cpu_cores = Math.Max(1, Environment.ProcessorCount),
                gpu_units = 0,
                ram_gb = 4,
                platform,
                architecture = DeviceInfo.DeviceType.ToString().ToLowerInvariant()
            });
        response.EnsureSuccessStatusCode();
        var payload = await response.Content.ReadFromJsonAsync<Enrollment>(_json)
            ?? throw new InvalidOperationException("Empty enrollment response.");
        NodeId = payload.Node.Id;
        NodeToken = payload.NodeToken;
        await SecureStorage.Default.SetAsync("sharedbrain-node-id", NodeId);
        await SecureStorage.Default.SetAsync("sharedbrain-node-token", NodeToken);
        await SecureStorage.Default.SetAsync("sharedbrain-core", CoordinatorUrl);
    }

    private sealed class Enrollment
    {
        public Node Node { get; set; } = new();
        public string NodeToken { get; set; } = "";
    }

    private sealed class Node
    {
        public string Id { get; set; } = "";
    }
}
