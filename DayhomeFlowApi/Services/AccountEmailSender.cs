using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;

namespace DayhomeFlowApi.Services;

/// <summary>
/// Sends account emails over HTTPS, through the Gmail script in docs/email-setup.md or
/// through Resend. SMTP is not an option because Render blocks SMTP ports on free services.
/// </summary>
public class AccountEmailSender
{
    private readonly HttpClient _http;
    private readonly IConfiguration _configuration;
    private readonly IHostEnvironment _environment;
    private readonly ILogger<AccountEmailSender> _logger;

    public AccountEmailSender(
        HttpClient http,
        IConfiguration configuration,
        IHostEnvironment environment,
        ILogger<AccountEmailSender> logger)
    {
        _http = http;
        _configuration = configuration;
        _environment = environment;
        _logger = logger;
    }

    private string? ResendApiKey => _configuration["Email:ResendApiKey"];
    private string? From => _configuration["Email:From"];
    private string? GmailScriptUrl => _configuration["Email:GmailScriptUrl"];
    private string? GmailScriptSecret => _configuration["Email:GmailScriptSecret"];

    private bool HasResend =>
        !string.IsNullOrWhiteSpace(ResendApiKey) && !string.IsNullOrWhiteSpace(From);

    private bool HasGmailScript =>
        !string.IsNullOrWhiteSpace(GmailScriptUrl) && !string.IsNullOrWhiteSpace(GmailScriptSecret);

    /// <summary>In development, emails are written to the console instead of sent.</summary>
    public bool IsAvailable => HasResend || HasGmailScript || _environment.IsDevelopment();

    public Task SendPasswordResetAsync(string email, string link) => SendAsync(
        email,
        "Reset your DayhomeFlow password",
        "Someone asked to reset the password for your DayhomeFlow account.\n\n" +
        $"Choose a new password here:\n{link}\n\n" +
        "The link works once and expires in 1 hour. " +
        "If this wasn't you, ignore this email and your password won't change.\n");

    public Task SendConfirmationAsync(string email, string link) => SendAsync(
        email,
        "Confirm your email for DayhomeFlow",
        "This email address was used to create a DayhomeFlow account.\n\n" +
        $"Confirm it's yours here:\n{link}\n\n" +
        "The link expires in 7 days. If this wasn't you, ignore this email.\n");

    private async Task SendAsync(string email, string subject, string text)
    {
        try
        {
            if (HasResend)
            {
                await SendWithResendAsync(email, subject, text);
            }
            else if (HasGmailScript)
            {
                await SendWithGmailScriptAsync(email, subject, text);
            }
            else if (_environment.IsDevelopment())
            {
                _logger.LogWarning("Email for {Email}: {Subject}\n{Text}", email, subject, text);
            }
        }
        catch (Exception exception)
        {
            _logger.LogError(exception, "The email \"{Subject}\" could not be sent.", subject);
        }
    }

    private async Task SendWithResendAsync(string email, string subject, string text)
    {
        var endpoint = _configuration["Email:Endpoint"] ?? "https://api.resend.com/emails";
        using var request = new HttpRequestMessage(HttpMethod.Post, endpoint);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", ResendApiKey);
        request.Content = JsonContent.Create(new { from = From, to = new[] { email }, subject, text });

        using var response = await _http.SendAsync(request);

        if (!response.IsSuccessStatusCode)
        {
            _logger.LogError(
                "The email \"{Subject}\" was rejected with status {Status}.",
                subject,
                (int)response.StatusCode);
        }
    }

    private async Task SendWithGmailScriptAsync(string email, string subject, string text)
    {
        // A string has a known length, so this isn't sent in chunks, which not every server reads.
        var mail = JsonSerializer.Serialize(new { secret = GmailScriptSecret, to = email, subject, text });
        using var content = new StringContent(mail, Encoding.UTF8, "application/json");
        using var response = await _http.PostAsync(GmailScriptUrl, content);
        var body = await response.Content.ReadAsStringAsync();

        // Google answers 200 even when the script fails, or shows a sign-in page when the
        // script isn't open to "Anyone", so only the script's own answer counts.
        if (!response.IsSuccessStatusCode || !SaysOk(body))
        {
            _logger.LogError(
                "The Gmail script did not send \"{Subject}\". Status {Status}: {Answer}",
                subject,
                (int)response.StatusCode,
                body.Length > 200 ? body[..200] : body);
        }
    }

    private static bool SaysOk(string body)
    {
        try
        {
            using var answer = JsonDocument.Parse(body);
            return answer.RootElement.ValueKind == JsonValueKind.Object &&
                answer.RootElement.TryGetProperty("ok", out var ok) &&
                ok.ValueKind == JsonValueKind.True;
        }
        catch (JsonException)
        {
            return false;
        }
    }
}
