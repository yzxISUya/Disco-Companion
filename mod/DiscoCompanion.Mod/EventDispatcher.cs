using System;
using System.IO;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;
using BepInEx.Logging;

namespace DiscoCompanion.Mod;

internal sealed class EventDispatcher : IDisposable
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        WriteIndented = false,
    };

    private readonly string _endpointUrl;
    private readonly string? _fallbackLogPath;
    private readonly ManualLogSource _log;
    private readonly HttpClient _http;
    private readonly Channel<string> _channel;
    private readonly CancellationTokenSource _cts = new();
    private int _disposed;
    private long _lastErrorLogTicks;

    public EventDispatcher(string endpointUrl, string? fallbackLogPath, ManualLogSource log)
    {
        _endpointUrl = endpointUrl;
        _fallbackLogPath = fallbackLogPath;
        _log = log;

        var handler = new SocketsHttpHandler
        {
            PooledConnectionLifetime = TimeSpan.FromSeconds(15),
            PooledConnectionIdleTimeout = TimeSpan.FromSeconds(3),
            ConnectTimeout = TimeSpan.FromMilliseconds(500),
            MaxConnectionsPerServer = 2,
        };

        _http = new HttpClient(handler, disposeHandler: true)
        {
            Timeout = TimeSpan.FromMilliseconds(1000),
        };
        _http.DefaultRequestHeaders.ConnectionClose = true;

        _channel = Channel.CreateBounded<string>(new BoundedChannelOptions(256)
        {
            FullMode = BoundedChannelFullMode.DropOldest,
            SingleReader = true,
            SingleWriter = false,
        });

        _ = Task.Run(WorkerLoopAsync);
        _ = Task.Run(HeartbeatLoopAsync);
    }

    public void Enqueue(object payload)
    {
        if (Volatile.Read(ref _disposed) != 0) return;
        try
        {
            string json = JsonSerializer.Serialize(payload, JsonOptions);
            _channel.Writer.TryWrite(json);
        }
        catch (Exception ex)
        {
            LogThrottled($"Serialize error: {ex.Message}");
        }
    }

    private async Task WorkerLoopAsync()
    {
        var reader = _channel.Reader;
        try
        {
            while (await reader.WaitToReadAsync(_cts.Token).ConfigureAwait(false))
            {
                while (reader.TryRead(out var json))
                {
                    if (_cts.IsCancellationRequested) return;
                    AppendFallbackLog(json);
                    await PostJsonAsync(json).ConfigureAwait(false);
                }
            }
        }
        catch (OperationCanceledException)
        {
            // Normal shutdown
        }
        catch (ObjectDisposedException)
        {
            // Normal shutdown
        }
        catch (Exception ex)
        {
            LogThrottled($"Worker loop error: {ex.Message}");
        }
    }

    private async Task HeartbeatLoopAsync()
    {
        try
        {
            Enqueue(new
            {
                type = "mod_ready",
                modVersion = Plugin.PluginVersion,
                timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            });

            while (!_cts.IsCancellationRequested)
            {
                await Task.Delay(TimeSpan.FromSeconds(8), _cts.Token).ConfigureAwait(false);
                Enqueue(new
                {
                    type = "heartbeat",
                    modVersion = Plugin.PluginVersion,
                    timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                });
            }
        }
        catch (OperationCanceledException)
        {
            // Normal shutdown
        }
        catch (ObjectDisposedException)
        {
            // Normal shutdown
        }
    }

    private async Task PostJsonAsync(string json)
    {
        if (Volatile.Read(ref _disposed) != 0) return;
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, _endpointUrl)
            {
                Content = new StringContent(json, Encoding.UTF8, "application/json"),
            };
            req.Headers.ConnectionClose = true;
            using var resp = await _http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, _cts.Token)
                .ConfigureAwait(false);
        }
        catch
        {
            // Expected when companion overlay is not running or shutting down
        }
    }

    private void AppendFallbackLog(string json)
    {
        if (string.IsNullOrEmpty(_fallbackLogPath)) return;
        if (json.Contains("\"type\":\"heartbeat\"", StringComparison.Ordinal)) return;
        try
        {
            var dir = Path.GetDirectoryName(_fallbackLogPath);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
            File.AppendAllText(_fallbackLogPath, json + Environment.NewLine, Encoding.UTF8);
        }
        catch
        {
            // Never disrupt gameplay on disk I/O error
        }
    }

    private void LogThrottled(string msg)
    {
        if (Volatile.Read(ref _disposed) != 0) return;
        long now = DateTime.UtcNow.Ticks;
        if (now - Interlocked.Read(ref _lastErrorLogTicks) > TimeSpan.FromSeconds(10).Ticks)
        {
            Interlocked.Exchange(ref _lastErrorLogTicks, now);
            _log.LogWarning(msg);
        }
    }

    public void Dispose()
    {
        if (Interlocked.Exchange(ref _disposed, 1) != 0) return;
        try
        {
            _cts.Cancel();
            _channel.Writer.TryComplete();
            _http.CancelPendingRequests();
            _http.Dispose();
            _cts.Dispose();
        }
        catch
        {
            // Never throw or block during Unity shutdown
        }
    }
}
