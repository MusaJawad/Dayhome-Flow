namespace DayhomeFlowApi.Services;

public static class FrontendUrl
{
    /// <summary>The website address used in emailed links, without a trailing slash.</summary>
    public static string Get(IConfiguration configuration)
    {
        var url = configuration["FrontendUrl"];

        if (string.IsNullOrWhiteSpace(url))
        {
            url = configuration.GetSection("AllowedOrigins").Get<string[]>()?.FirstOrDefault()
                ?? "http://localhost:5173";
        }

        return url.TrimEnd('/');
    }
}
