using System.ComponentModel.DataAnnotations;

namespace DayhomeFlowApi.Models;

public class PasswordResetToken
{
    public int Id { get; set; }

    [Required]
    public int UserId { get; set; }

    public User? User { get; set; }

    // Only a hash is stored, so a copy of the database can't be used to reset passwords.
    [Required]
    [MaxLength(64)]
    public string TokenHash { get; set; } = string.Empty;

    public DateTime CreatedAt { get; set; }

    public DateTime ExpiresAt { get; set; }
}
