using System.Net.Http.Headers;

namespace DayhomeFlowApi.Services;

/// <summary>
/// Sends reset links through Resend's HTTPS API. SMTP is not an option because
/// Render blocks SMTP ports on free services.
/// </summary>
public class PasswordResetEmailSender
{
    private readonly HttpClient _http;
    private readonly IConfiguration _configuration;
    private readonly IHostEnvironment _environment;
    private readonly ILogger<PasswordResetEmailSender> _logger;

    public PasswordResetEmailSender(
        HttpClient http,
        IConfiguration configuration,
        IHostEnvironment environment,
        ILogger<PasswordResetEmailSender> logger)
    {
        _http = http;
        _configuration = configuration;
        _environment = environment;
        _logger = logger;
    }

    private string? ApiKey => _configuration["Email:ResendApiKey"];
    private string? From => _configuration["Email:From"];

    private bool HasProvider =>
        !string.IsNullOrWhiteSpace(ApiKey) && !string.IsNullOrWhiteSpace(From);

    /// <summary>In development, links are written to the console instead of emailed.</summary>
    public bool IsAvailable => HasProvider || _environment.IsDevelopment();

    public async Task SendAsync(string email, string link)
    {
        if (!HasProvider)
        {
            if (_environment.IsDevelopment())
            {
                _logger.LogWarning("Password reset link for {Email}: {Link}", email, link);
            }

            return;
        }

        try
        {
            var endpoint = _configuration["Email:Endpoint"] ?? "https://api.resend.com/emails";
            using var request = new HttpRequestMessage(HttpMethod.Post, endpoint);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", ApiKey);
            request.Content = JsonContent.Create(new
            {
                from = From,
                to = new[] { email },
                subject = "Reset your DayhomeFlow password",
                text =
                    "Someone asked to reset the password for your DayhomeFlow account.\n\n" +
                    $"Choose a new password here:\n{link}\n\n" +
                    "The link works once and expires in 1 hour. " +
                    "If this wasn't you, ignore this email and your password won't change.\n"
            });

            using var response = await _http.SendAsync(request);

            if (!response.IsSuccessStatusCode)
            {
                _logger.LogError(
                    "Password reset email was rejected with status {Status}.",
                    (int)response.StatusCode);
            }
        }
        catch (Exception exception)
        {
            _logger.LogError(exception, "Password reset email could not be sent.");
        }
    }
}
