using System.Security.Claims;
using DayhomeFlowApi.Data;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;

namespace DayhomeFlowApi.Security;

public static class SessionValidator
{
    /// <summary>Rejects logins for deleted accounts, and any made before a password reset.</summary>
    public static async Task ValidateAsync(TokenValidatedContext context)
    {
        var database = context.HttpContext.RequestServices.GetRequiredService<DayhomeFlowContext>();
        var idClaim = context.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);

        if (!int.TryParse(idClaim, out var userId))
        {
            context.Fail("Missing user.");
            return;
        }

        var user = await database.Users
            .Where(u => u.Id == userId)
            .Select(u => new { u.PasswordChangedAt })
            .FirstOrDefaultAsync();

        if (user == null)
        {
            context.Fail("Account no longer exists.");
            return;
        }

        if (user.PasswordChangedAt is { } changedAt)
        {
            var changed = new DateTimeOffset(DateTime.SpecifyKind(changedAt, DateTimeKind.Utc)).ToUnixTimeSeconds();
            var issued = context.Principal?.FindFirstValue("iat");

            if (!long.TryParse(issued, out var issuedAt) || issuedAt < changed)
            {
                context.Fail("Password was changed.");
            }
        }
    }
}
