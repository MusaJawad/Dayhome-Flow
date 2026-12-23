using System.Security.Cryptography;
using System.Text;

namespace DayhomeFlowApi.Security;

public static class JwtKeyValidator
{
    // SHA-256 of the development key that was once committed to the public repository.
    private const string LeakedKeyHash = "499EFADB567497FAC12ECE3A4F18D52EA96C7E5156BBC676C14D7F12A662B7D6";

    public static void Validate(string? key, bool isDevelopment)
    {
        if (string.IsNullOrWhiteSpace(key))
        {
            throw new InvalidOperationException("JWT key is missing.");
        }

        var bytes = Encoding.UTF8.GetBytes(key);

        if (bytes.Length < 32)
        {
            throw new InvalidOperationException("JWT key must be at least 32 bytes long.");
        }

        if (!isDevelopment && Convert.ToHexString(SHA256.HashData(bytes)) == LeakedKeyHash)
        {
            throw new InvalidOperationException(
                "Jwt:Key is a key that was published on GitHub. Set a new random key.");
        }
    }
}
