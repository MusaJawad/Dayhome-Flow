using System.ComponentModel.DataAnnotations;

namespace DayhomeFlowApi.Models;

/// <summary>
/// One reading of a paper sheet. Used to see how accurate the model is.
/// Never holds the photo (which stays on the device) or anything written on it.
/// </summary>
public class ScanRun
{
    public int Id { get; set; }

    [Required]
    public int UserId { get; set; }

    public User? User { get; set; }

    public DateTime CreatedAt { get; set; }

    [MaxLength(60)]
    public string Model { get; set; } = string.Empty;

    [MaxLength(20)]
    public string Status { get; set; } = "Read";

    public int DurationMs { get; set; }

    public int EntryCount { get; set; }

    public int FlaggedCount { get; set; }

    public int SavedCount { get; set; }

    /// <summary>Saved rows the educator had to change, so we can measure accuracy.</summary>
    public int CorrectedCount { get; set; }
}
