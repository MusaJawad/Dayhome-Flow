using System.ComponentModel.DataAnnotations;

namespace DayhomeFlowApi.Dtos;

public class ForgotPasswordDto
{
    [Required]
    [EmailAddress]
    [MaxLength(150)]
    public string Email { get; set; } = string.Empty;
}

public class ResetPasswordDto
{
    [Required]
    [MaxLength(200)]
    public string Token { get; set; } = string.Empty;

    [Required]
    [MinLength(8)]
    public string Password { get; set; } = string.Empty;
}

public class ConfirmEmailDto
{
    [Required]
    [MaxLength(2000)]
    public string Token { get; set; } = string.Empty;
}

public class AccountStatusDto
{
    public string Email { get; set; } = string.Empty;

    public bool EmailConfirmed { get; set; }

    /// <summary>False until an email service is configured, so nobody is asked for a link that can't arrive.</summary>
    public bool CanSendEmail { get; set; }
}

public class DeleteAccountDto
{
    [Required]
    public string Password { get; set; } = string.Empty;
}
