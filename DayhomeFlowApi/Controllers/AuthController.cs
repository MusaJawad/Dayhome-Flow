using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using DayhomeFlowApi.Data;
using DayhomeFlowApi.Dtos;
using DayhomeFlowApi.Models;
using DayhomeFlowApi.Security;
using DayhomeFlowApi.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.AspNetCore.RateLimiting;
namespace DayhomeFlowApi.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly DayhomeFlowContext _context;
    private readonly IConfiguration _configuration;
    private readonly LoginAttemptLimiter _loginAttemptLimiter;
    private readonly EmailConfirmation _emailConfirmation;

    public AuthController(
        DayhomeFlowContext context,
        IConfiguration configuration,
        LoginAttemptLimiter loginAttemptLimiter,
        EmailConfirmation emailConfirmation)
    {
        _context = context;
        _configuration = configuration;
        _loginAttemptLimiter = loginAttemptLimiter;
        _emailConfirmation = emailConfirmation;
    }


    [EnableRateLimiting(AuthRateLimits.PolicyName)]
    [HttpPost("register")]
    public async Task<ActionResult<AuthResponseDto>> Register(RegisterUserDto registerDto)
    {
        var emailExists = await _context.Users
            .AnyAsync(u => u.Email.ToLower() == registerDto.Email.ToLower());

        if (emailExists)
        {
            return BadRequest(new { message = "Email is already registered." });
        }

        var user = new User
        {
            Email = registerDto.Email,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(registerDto.Password)
        };

        _context.Users.Add(user);
        await _context.SaveChangesAsync();

        var profile = new ProviderProfile
        {
            UserId = user.Id,
            BusinessName = registerDto.BusinessName,
            ProviderName = registerDto.ProviderName,
            Email = registerDto.Email,
            Phone = registerDto.Phone
        };

        _context.ProviderProfiles.Add(profile);
        await _context.SaveChangesAsync();

        // Not awaited, so a slow or failed email never holds up signing up.
        _ = _emailConfirmation.SendAsync(user);

        var token = GenerateJwtToken(user);

        return Ok(new AuthResponseDto
        {
            Token = token,
            Email = user.Email,
            BusinessName = profile.BusinessName,
            ProviderName = profile.ProviderName
        });
    }

    [EnableRateLimiting(AuthRateLimits.PolicyName)]
    [HttpPost("login")]
    public async Task<ActionResult<AuthResponseDto>> Login(LoginUserDto loginDto)
    {
        if (!_loginAttemptLimiter.TryAcquire(loginDto.Email))
        {
            return StatusCode(
                StatusCodes.Status429TooManyRequests,
                new { message = "Too many login attempts. Please try again in a minute." });
        }

        var user = await _context.Users
            .Include(u => u.ProviderProfile)
            .FirstOrDefaultAsync(u => u.Email.ToLower() == loginDto.Email.ToLower());

        if (user == null)
        {
            return Unauthorized(new { message = "Invalid email or password." });
        }

        var passwordIsValid = BCrypt.Net.BCrypt.Verify(loginDto.Password, user.PasswordHash);

        if (!passwordIsValid)
        {
            return Unauthorized(new { message = "Invalid email or password." });
        }

        var token = GenerateJwtToken(user);

        return Ok(new AuthResponseDto
        {
            Token = token,
            Email = user.Email,
            BusinessName = user.ProviderProfile?.BusinessName,
            ProviderName = user.ProviderProfile?.ProviderName
        });
    }

    private string GenerateJwtToken(User user)
    {
        var jwtKey = _configuration["Jwt:Key"];
        var jwtIssuer = _configuration["Jwt:Issuer"];
        var jwtAudience = _configuration["Jwt:Audience"];

        if (string.IsNullOrWhiteSpace(jwtKey))
        {
            throw new InvalidOperationException("JWT key is missing.");
        }

        var securityKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey));
        var credentials = new SigningCredentials(securityKey, SecurityAlgorithms.HmacSha256);

        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new Claim(ClaimTypes.Email, user.Email),
            new Claim(
                JwtRegisteredClaimNames.Iat,
                DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(),
                ClaimValueTypes.Integer64)
        };

        var token = new JwtSecurityToken(
            issuer: jwtIssuer,
            audience: jwtAudience,
            claims: claims,
            expires: DateTime.UtcNow.AddHours(2),
            signingCredentials: credentials
        );

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}