using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using DayhomeFlowApi.Data;
using DayhomeFlowApi.Dtos;
using DayhomeFlowApi.Models;
using DayhomeFlowApi.Security;
using DayhomeFlowApi.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace DayhomeFlowApi.Controllers;

[ApiController]
[Route("api/[controller]")]
[EnableRateLimiting(AuthRateLimits.PolicyName)]
public class AccountController : ControllerBase
{
    private const int MaxActiveLinks = 3;
    private static readonly TimeSpan LinkLifetime = TimeSpan.FromHours(1);

    private readonly DayhomeFlowContext _context;
    private readonly IConfiguration _configuration;
    private readonly PasswordResetEmailSender _emailSender;

    public AccountController(
        DayhomeFlowContext context,
        IConfiguration configuration,
        PasswordResetEmailSender emailSender)
    {
        _context = context;
        _configuration = configuration;
        _emailSender = emailSender;
    }

    [HttpPost("forgot-password")]
    public async Task<IActionResult> ForgotPassword(ForgotPasswordDto dto)
    {
        if (!_emailSender.IsAvailable)
        {
            return StatusCode(
                StatusCodes.Status503ServiceUnavailable,
                new { message = "Password reset emails aren't set up yet. Email us and we'll help." });
        }

        var now = DateTime.UtcNow;
        var email = dto.Email.Trim().ToLower();
        var user = await _context.Users.FirstOrDefaultAsync(u => u.Email.ToLower() == email);

        if (user != null)
        {
            await _context.PasswordResetTokens
                .Where(t => t.UserId == user.Id && t.ExpiresAt <= now)
                .ExecuteDeleteAsync();

            var activeLinks = await _context.PasswordResetTokens.CountAsync(t => t.UserId == user.Id);

            // Stops someone from filling another person's inbox.
            if (activeLinks < MaxActiveLinks)
            {
                var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));

                _context.PasswordResetTokens.Add(new PasswordResetToken
                {
                    UserId = user.Id,
                    TokenHash = Hash(token),
                    CreatedAt = now,
                    ExpiresAt = now.Add(LinkLifetime)
                });
                await _context.SaveChangesAsync();

                // The token sits after "#", so browsers never send it to a server or log it.
                // Sending is not awaited, so response time doesn't reveal who has an account.
                _ = _emailSender.SendAsync(user.Email, $"{GetFrontendUrl()}/reset-password#{token}");
            }
        }

        // Same answer either way, so this can't be used to look up who has an account.
        return NoContent();
    }

    [HttpPost("reset-password")]
    public async Task<IActionResult> ResetPassword(ResetPasswordDto dto)
    {
        var now = DateTime.UtcNow;
        var hash = Hash(dto.Token);

        await using var transaction = await _context.Database.BeginTransactionAsync();

        var token = await _context.PasswordResetTokens
            .AsNoTracking()
            .FirstOrDefaultAsync(t => t.TokenHash == hash && t.ExpiresAt > now);

        // Deleting the token claims it, so two requests can't both use one link.
        if (token == null ||
            await _context.PasswordResetTokens.Where(t => t.Id == token.Id).ExecuteDeleteAsync() == 0)
        {
            return BadRequest(new { message = "This link has expired or was already used. Ask for a new one." });
        }

        var user = await _context.Users.SingleAsync(u => u.Id == token.UserId);
        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(dto.Password);
        user.PasswordChangedAt = now;

        await _context.PasswordResetTokens.Where(t => t.UserId == user.Id).ExecuteDeleteAsync();
        await _context.SaveChangesAsync();
        await transaction.CommitAsync();

        return NoContent();
    }

    /// <summary>Permanently deletes the account with its children, attendance and profile.</summary>
    [Authorize]
    [HttpPost("delete")]
    public async Task<IActionResult> Delete(DeleteAccountDto dto)
    {
        var userId = int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var user = await _context.Users.SingleAsync(u => u.Id == userId);

        if (!BCrypt.Net.BCrypt.Verify(dto.Password, user.PasswordHash))
        {
            return BadRequest(new { message = "That password isn't right." });
        }

        // The database removes everything that belongs to the user (cascade delete).
        _context.Users.Remove(user);
        await _context.SaveChangesAsync();

        return NoContent();
    }

    private string GetFrontendUrl()
    {
        var url = _configuration["FrontendUrl"];

        if (string.IsNullOrWhiteSpace(url))
        {
            url = _configuration.GetSection("AllowedOrigins").Get<string[]>()?.FirstOrDefault()
                ?? "http://localhost:5173";
        }

        return url.TrimEnd('/');
    }

    private static string Hash(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}
