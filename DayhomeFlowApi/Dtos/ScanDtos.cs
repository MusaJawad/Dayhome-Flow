using System.ComponentModel.DataAnnotations;

namespace DayhomeFlowApi.Dtos;

public class ScanResultDto
{
    public int ScanId { get; set; }
    public List<ScanRowDto> Rows { get; set; } = new();
}

public class ScanRowDto
{
    /// <summary>The name as written on the sheet.</summary>
    public string Name { get; set; } = string.Empty;
    public int? ChildId { get; set; }
    public string? Date { get; set; }
    public bool WasPresent { get; set; }
    public string? DropOff { get; set; }
    public string? PickUp { get; set; }

    /// <summary>Set when the sheet shows a total instead of times.</summary>
    public decimal? HoursOnly { get; set; }

    /// <summary>Codes from <see cref="Scanning.ScanIssues"/>. Empty means nothing looked wrong.</summary>
    public List<string> Issues { get; set; } = new();
    public ExistingDayDto? Existing { get; set; }
}

public class ExistingDayDto
{
    public bool WasPresent { get; set; }
    public string? DropOff { get; set; }
    public string? PickUp { get; set; }
}

public class SaveScanDto
{
    public int ScanId { get; set; }

    [MaxLength(30)]
    public List<NewChildDto> NewChildren { get; set; } = new();

    [Required]
    [MinLength(1)]
    [MaxLength(500)]
    public List<SaveScanRowDto> Rows { get; set; } = new();

    [Range(0, 500)]
    public int CorrectedCount { get; set; }
}

public class NewChildDto
{
    [Required]
    [MaxLength(120)]
    public string Key { get; set; } = string.Empty;

    [Required]
    [MaxLength(100)]
    public string FirstName { get; set; } = string.Empty;

    [Required]
    [MaxLength(100)]
    public string LastName { get; set; } = string.Empty;
}

public class SaveScanRowDto
{
    public int? ChildId { get; set; }

    /// <summary>Points at a child in NewChildren when ChildId is empty.</summary>
    [MaxLength(120)]
    public string? NewChildKey { get; set; }

    public DateOnly Date { get; set; }
    public bool WasPresent { get; set; }
    public TimeOnly? DropOff { get; set; }
    public TimeOnly? PickUp { get; set; }

    /// <summary>Must be true to overwrite a day that already has a record.</summary>
    public bool Replace { get; set; }
}
