using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using DayhomeFlowApi.Models;
using Microsoft.IdentityModel.Tokens;

namespace DayhomeFlowApi.Services;

/// <summary>
/// Creates and checks the links that confirm an email address. The link is signed, so nothing
/// is stored, and its own audience keeps it from ever working as a login.
/// </summary>
public class EmailConfirmation
{
    private const string Audience = "DayhomeFlowEmailConfirmation";
    private static readonly TimeSpan LinkLifetime = TimeSpan.FromDays(7);

    private readonly IConfiguration _configuration;
    private readonly AccountEmailSender _emailSender;

    public EmailConfirmation(IConfiguration configuration, AccountEmailSender emailSender)
    {
        _configuration = configuration;
        _emailSender = emailSender;
    }

    private SymmetricSecurityKey Key => new(Encoding.UTF8.GetBytes(_configuration["Jwt:Key"]!));

    public Task SendAsync(User user)
    {
        var token = new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken(
            issuer: _configuration["Jwt:Issuer"],
            audience: Audience,
            claims:
            [
                new Claim(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
                new Claim(JwtRegisteredClaimNames.Email, user.Email)
            ],
            expires: DateTime.UtcNow.Add(LinkLifetime),
            signingCredentials: new SigningCredentials(Key, SecurityAlgorithms.HmacSha256)));

        // The token sits after "#", so browsers never send it to a server or log it.
        return _emailSender.SendConfirmationAsync(
            user.Email,
            $"{FrontendUrl.Get(_configuration)}/verify-email#{token}");
    }

    /// <summary>Returns whose address the link confirms, or null when the link is invalid.</summary>
    public async Task<(int UserId, string Email)?> ReadAsync(string token)
    {
        var handler = new JwtSecurityTokenHandler { MapInboundClaims = false };
        var result = await handler.ValidateTokenAsync(token, new TokenValidationParameters
        {
            ValidIssuer = _configuration["Jwt:Issuer"],
            ValidAudience = Audience,
            IssuerSigningKey = Key
        });

        if (!result.IsValid ||
            !int.TryParse(result.ClaimsIdentity.FindFirst(JwtRegisteredClaimNames.Sub)?.Value, out var userId) ||
            result.ClaimsIdentity.FindFirst(JwtRegisteredClaimNames.Email)?.Value is not { } email)
        {
            return null;
        }

        return (userId, email);
    }
}
