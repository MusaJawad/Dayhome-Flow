using System.Threading.RateLimiting;

namespace DayhomeFlowApi.Security;

public static class AuthRateLimits
{
    public const string PolicyName = "auth";

    // Render sits behind Cloudflare, which sets CF-Connecting-IP to the real
    // visitor address. X-Forwarded-For is not used because clients can fake it.
    // Anyone reaching the API without Cloudflare could fake this header too, so
    // LoginAttemptLimiter also limits attempts per account.
    public static string GetClientKey(HttpContext context)
    {
        var cloudflareIp = context.Request.Headers["CF-Connecting-IP"].ToString();

        if (System.Net.IPAddress.TryParse(cloudflareIp, out var address))
        {
            return address.ToString();
        }

        return context.Connection.RemoteIpAddress?.ToString() ?? "unknown";
    }

    public static FixedWindowRateLimiterOptions PerMinute(int permitLimit) => new()
    {
        PermitLimit = permitLimit,
        Window = TimeSpan.FromMinutes(1),
        QueueLimit = 0
    };
}

/// <summary>Limits login attempts per email, whichever address they come from.</summary>
public sealed class LoginAttemptLimiter : IDisposable
{
    private readonly PartitionedRateLimiter<string> _limiter =
        PartitionedRateLimiter.Create<string, string>(email =>
            RateLimitPartition.GetFixedWindowLimiter(
                email.Trim().ToLowerInvariant(),
                _ => AuthRateLimits.PerMinute(10)));

    public bool TryAcquire(string email)
    {
        using var lease = _limiter.AttemptAcquire(email);
        return lease.IsAcquired;
    }

    public void Dispose() => _limiter.Dispose();
}


/// <summary>Limits how many confirmation emails one account can ask for.</summary>
public sealed class ConfirmationEmailLimiter : IDisposable
{
    private readonly PartitionedRateLimiter<int> _limiter =
        PartitionedRateLimiter.Create<int, int>(userId =>
            RateLimitPartition.GetFixedWindowLimiter(
                userId,
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = 3,
                    Window = TimeSpan.FromHours(1),
                    QueueLimit = 0
                }));

    public bool TryAcquire(int userId)
    {
        using var lease = _limiter.AttemptAcquire(userId);
        return lease.IsAcquired;
    }

    public void Dispose() => _limiter.Dispose();
}
