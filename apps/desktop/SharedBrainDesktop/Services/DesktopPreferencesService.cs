using System.Text.Json;

namespace SharedBrainDesktop.Services;

public sealed class DesktopPreferences
{
    public string Theme { get; set; } = "dark";
    public string Language { get; set; } = "pt-BR";
}

public sealed class DesktopPreferencesService
{
    private static readonly JsonSerializerOptions SerializerOptions = new()
    {
        WriteIndented = true
    };

    private readonly object _gate = new();
    private readonly string _settingsPath;

    public DesktopPreferencesService(string? settingsPath = null)
    {
        _settingsPath = settingsPath ?? Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "SharedBrain",
            "desktop-preferences.json");
        Current = Load();
    }

    public DesktopPreferences Current { get; private set; }

    public void SetTheme(string theme)
    {
        lock (_gate)
        {
            Current.Theme = NormalizeTheme(theme);
            Save();
        }
    }

    public void SetLanguage(string language)
    {
        lock (_gate)
        {
            Current.Language = NormalizeLanguage(language);
            Save();
        }
    }

    public static string NormalizeTheme(string? theme) => theme?.Trim().ToLowerInvariant() switch
    {
        "light" => "light",
        "system" or "default" => "system",
        _ => "dark"
    };

    public static string NormalizeLanguage(string? language) => language?.Trim() switch
    {
        "en" or "en-US" => "en-US",
        "es" or "es-ES" or "es-419" => "es-419",
        "system" or "default" => "system",
        _ => "pt-BR"
    };

    private DesktopPreferences Load()
    {
        try
        {
            if (!File.Exists(_settingsPath))
            {
                return new DesktopPreferences();
            }

            var loaded = JsonSerializer.Deserialize<DesktopPreferences>(
                File.ReadAllText(_settingsPath),
                SerializerOptions) ?? new DesktopPreferences();
            loaded.Theme = NormalizeTheme(loaded.Theme);
            loaded.Language = NormalizeLanguage(loaded.Language);
            return loaded;
        }
        catch (JsonException)
        {
            return new DesktopPreferences();
        }
        catch (IOException)
        {
            return new DesktopPreferences();
        }
        catch (UnauthorizedAccessException)
        {
            return new DesktopPreferences();
        }
    }

    private void Save()
    {
        try
        {
            var directory = Path.GetDirectoryName(_settingsPath);
            if (!string.IsNullOrWhiteSpace(directory))
            {
                Directory.CreateDirectory(directory);
            }

            var temporaryPath = $"{_settingsPath}.tmp";
            File.WriteAllText(
                temporaryPath,
                JsonSerializer.Serialize(Current, SerializerOptions));
            File.Move(temporaryPath, _settingsPath, true);
        }
        catch (IOException)
        {
            // A preferência continua aplicada nesta execução mesmo se o disco estiver indisponível.
        }
        catch (UnauthorizedAccessException)
        {
            // A preferência continua aplicada nesta execução mesmo se o disco estiver indisponível.
        }
    }
}
