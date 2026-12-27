using System;
using System.Collections.Generic;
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
    private const long MaxFallbackLogBytes = 2 * 1024 * 1024;
    private const int RetainedLogLinesOnRotate = 500;
    private static readonly TimeSpan OfflineBackoffDuration = TimeSpan.FromSeconds(3);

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
    private readonly Task _workerTask;
    private readonly Task _heartbeatTask;
    private int _disposed;
    private long _lastErrorLogTicks;
    private long _backoffUntilTicks;
    private int _logWriteBatches;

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

        _workerTask = Task.Run(WorkerLoopAsync);
        _heartbeatTask = Task.Run(HeartbeatLoopAsync);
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
        var batch = new List<string>(16);
        try
        {
            while (await reader.WaitToReadAsync(_cts.Token).ConfigureAwait(false))
            {
                batch.Clear();
                while (batch.Count < 64 && reader.TryRead(out var json))
                {
                    batch.Add(json);
                }

                if (batch.Count == 0) continue;

                // Always persist non-heartbeat events first so offline timeouts never drop fallback logs
                AppendFallbackLogBatch(batch);

                foreach (var json in batch)
                {
                    if (_cts.IsCancellationRequested) return;

                    bool isProbe = json.Contains("\"type\":\"heartbeat\"", StringComparison.Ordinal)
                        || json.Contains("\"type\":\"mod_ready\"", StringComparison.Ordinal);

                    if (!isProbe && DateTime.UtcNow.Ticks < Interlocked.Read(ref _backoffUntilTicks))
                    {
                        continue;
                    }

                    bool ok = await PostJsonAsync(json).ConfigureAwait(false);
                    if (ok)
                    {
                        Interlocked.Exchange(ref _backoffUntilTicks, 0);
                    }
                    else
                    {
                        Interlocked.Exchange(
                            ref _backoffUntilTicks,
                            DateTime.UtcNow.Add(OfflineBackoffDuration).Ticks);
                    }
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
                fallbackLogPath = _fallbackLogPath,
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

    private async Task<bool> PostJsonAsync(string json)
    {
        if (Volatile.Read(ref _disposed) != 0) return false;
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, _endpointUrl)
            {
                Content = new StringContent(json, Encoding.UTF8, "application/json"),
            };
            req.Headers.ConnectionClose = true;
            using var resp = await _http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, _cts.Token)
                .ConfigureAwait(false);
            return resp.IsSuccessStatusCode;
        }
        catch
        {
            // Expected when companion overlay is not running or shutting down
            return false;
        }
    }

    private void AppendFallbackLogBatch(List<string> batch)
    {
        if (string.IsNullOrEmpty(_fallbackLogPath)) return;
        try
        {
            var toWrite = new List<string>(batch.Count);
            foreach (var json in batch)
            {
                if (!json.Contains("\"type\":\"heartbeat\"", StringComparison.Ordinal))
                {
                    toWrite.Add(json);
                }
            }

            if (toWrite.Count == 0) return;

            var dir = Path.GetDirectoryName(_fallbackLogPath);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
            File.AppendAllLines(_fallbackLogPath, toWrite, Encoding.UTF8);

            if ((++_logWriteBatches % 25) == 1)
            {
                RotateFallbackLogIfNeeded();
            }
        }
        catch
        {
            // Never disrupt gameplay on disk I/O error
        }
    }

    private void RotateFallbackLogIfNeeded()
    {
        if (string.IsNullOrEmpty(_fallbackLogPath)) return;
        try
        {
            var fi = new FileInfo(_fallbackLogPath);
            if (!fi.Exists || fi.Length <= MaxFallbackLogBytes) return;

            var ring = new Queue<string>(RetainedLogLinesOnRotate + 1);
            foreach (var line in File.ReadLines(_fallbackLogPath, Encoding.UTF8))
            {
                if (ring.Count >= RetainedLogLinesOnRotate)
                {
                    ring.Dequeue();
                }
                ring.Enqueue(line);
            }

            string tmpPath = _fallbackLogPath + ".tmp";
            File.WriteAllLines(tmpPath, ring, Encoding.UTF8);
            File.Move(tmpPath, _fallbackLogPath, overwrite: true);
        }
        catch
        {
            // Never disrupt gameplay on log rotation error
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
            try
            {
                Task.WhenAll(_workerTask, _heartbeatTask).Wait(150);
            }
            catch
            {
                // Best-effort bounded wait during Unity teardown
            }
            _http.Dispose();
            _cts.Dispose();
        }
        catch
        {
            // Never throw or block during Unity shutdown
        }
    }
}
