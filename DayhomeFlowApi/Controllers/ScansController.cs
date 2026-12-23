using System.Diagnostics;
using System.Security.Claims;
using DayhomeFlowApi.Data;
using DayhomeFlowApi.Dtos;
using DayhomeFlowApi.Models;
using DayhomeFlowApi.Scanning;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DayhomeFlowApi.Controllers;

/// <summary>Reads a photo of a paper sheet, then saves only what the educator approves.</summary>
[ApiController]
[Route("api/[controller]")]
[Authorize]
public class ScansController(
    DayhomeFlowContext context,
    SheetReader reader,
    IConfiguration configuration) : ControllerBase
{
    private const long MaxPhotoBytes = 6 * 1024 * 1024;

    [HttpGet("status")]
    public ActionResult Status() => Ok(new { available = IsAvailable() });

    [HttpPost]
    [RequestSizeLimit(MaxPhotoBytes + 64 * 1024)]
    public async Task<ActionResult<ScanResultDto>> Read(
        [FromForm] IFormFile? photo, [FromForm] int year, [FromForm] int month, [FromForm] DateOnly today,
        CancellationToken cancellationToken)
    {
        if (!IsAvailable()) return NotFound(new { message = "Photo scanning isn't turned on for your account yet." });
        if (month is < 1 or > 12 || year is < 2000 or > 2100) return BadRequest(new { message = "Choose a month." });
        if (photo == null || photo.Length is 0 or > MaxPhotoBytes)
            return BadRequest(new { message = "Choose a photo smaller than 6 MB." });

        // "Today" comes from the educator's device. Allow a day either way for time zones.
        var utcToday = DateOnly.FromDateTime(DateTime.UtcNow);
        if (Math.Abs(today.DayNumber - utcToday.DayNumber) > 1) today = utcToday;

        using var buffer = new MemoryStream();
        await photo.CopyToAsync(buffer, cancellationToken);
        var image = buffer.ToArray();

        // Trust the bytes, not the file name or the browser's label.
        if (DetectType(image) is not { } mediaType)
            return BadRequest(new { message = "That file isn't a JPEG, PNG or WebP photo." });

        var userId = GetUserId();
        var since = DateTime.UtcNow.AddDays(-1);
        var usedByUser = await context.ScanRuns.CountAsync(s => s.UserId == userId && s.CreatedAt > since, cancellationToken);
        var usedByAll = await context.ScanRuns.CountAsync(s => s.CreatedAt > since, cancellationToken);

        if (usedByUser >= configuration.GetValue("Vision:DailyLimitPerUser", 15) ||
            usedByAll >= configuration.GetValue("Vision:DailyLimitTotal", 100))
        {
            return StatusCode(StatusCodes.Status429TooManyRequests,
                new { message = "That's the limit for photos today. Try again tomorrow, or enter times by hand." });
        }

        var run = new ScanRun { UserId = userId, CreatedAt = DateTime.UtcNow, Model = reader.Model };
        context.ScanRuns.Add(run);
        await context.SaveChangesAsync(cancellationToken);

        var timer = Stopwatch.StartNew();
        SheetReaderResult result;
        try
        {
            result = await reader.ReadAsync(image, mediaType, year, month, cancellationToken);
        }
        catch (SheetReaderException exception)
        {
            await Finish(run, "Failed", timer);
            return StatusCode(StatusCodes.Status502BadGateway, new { message = exception.Message });
        }

        run.InputTokens = result.InputTokens;
        run.OutputTokens = result.OutputTokens;

        if (!result.Reading.IsAttendanceSheet || result.Reading.Entries.Count == 0)
        {
            await Finish(run, "Empty", timer);
            return UnprocessableEntity(new { message = "No attendance was found in this photo. Fit the whole sheet in the frame, in good light." });
        }

        var children = await context.Children.Where(c => c.UserId == userId && c.IsActive).ToListAsync(cancellationToken);
        var existing = (await context.AttendanceRecords
                .Where(a => a.UserId == userId)
                .Where(a => a.Date >= StartOf(year, month).AddMonths(-1) && a.Date < StartOf(year, month).AddMonths(2))
                .ToListAsync(cancellationToken))
            .GroupBy(a => (a.ChildId, DateOnly.FromDateTime(a.Date)))
            .ToDictionary(g => g.Key, g => g.First());

        var rows = ScanPipeline.Check(result.Reading, year, month, today, children, existing);
        run.EntryCount = rows.Count;
        run.FlaggedCount = rows.Count(row => row.Issues.Count > 0);
        await Finish(run, "Read", timer);

        return Ok(new ScanResultDto { ScanId = run.Id, Rows = rows });
    }

    [HttpPost("save")]
    public async Task<ActionResult> Save(SaveScanDto dto)
    {
        var userId = GetUserId();
        var run = await context.ScanRuns.FirstOrDefaultAsync(s => s.Id == dto.ScanId && s.UserId == userId);
        if (run == null) return NotFound(new { message = "Scan not found. Take the photo again." });
        if (run.Status == "Saved") return BadRequest(new { message = "This sheet was already saved." });

        await using var transaction = await context.Database.BeginTransactionAsync();

        var newChildren = new Dictionary<string, Child>();
        foreach (var item in dto.NewChildren)
        {
            var child = new Child { UserId = userId, FirstName = item.FirstName.Trim(), LastName = item.LastName.Trim() };
            if (!newChildren.TryAdd(item.Key, child)) return BadRequest(new { message = "The same new child is listed twice." });
            context.Children.Add(child);
        }
        await context.SaveChangesAsync();

        var ownChildren = (await context.Children.Where(c => c.UserId == userId).Select(c => c.Id).ToListAsync()).ToHashSet();
        var days = new Dictionary<(int, DateOnly), SaveScanRowDto>();

        foreach (var row in dto.Rows)
        {
            var childId = row.ChildId ??
                (row.NewChildKey != null && newChildren.TryGetValue(row.NewChildKey, out var added) ? added.Id : 0);

            if (!ownChildren.Contains(childId)) return BadRequest(new { message = "Choose a child for every row." });
            if (row.Date.Year is < 2000 or > 2100) return BadRequest(new { message = "Check the dates." });
            if (row.WasPresent && row.DropOff == null) return BadRequest(new { message = "Every present day needs a drop-off time." });
            if (row.WasPresent && row.PickUp != null && row.PickUp <= row.DropOff)
                return BadRequest(new { message = $"Pick-up has to be later than drop-off on {row.Date:MMMM d}." });
            if (!days.TryAdd((childId, row.Date), row))
                return BadRequest(new { message = $"The same child is listed twice on {row.Date:MMMM d}." });
        }

        var first = ToUtc(days.Keys.Min(key => key.Item2));
        var last = ToUtc(days.Keys.Max(key => key.Item2));
        var existing = (await context.AttendanceRecords
                .Where(a => a.UserId == userId && a.Date >= first && a.Date <= last).ToListAsync())
            .GroupBy(a => (a.ChildId, DateOnly.FromDateTime(a.Date)))
            .ToDictionary(g => g.Key, g => g.First());

        foreach (var ((childId, date), row) in days)
        {
            if (existing.TryGetValue((childId, date), out var record))
            {
                if (!row.Replace)
                    return Conflict(new { message = $"{date:MMMM d} already has a record. Choose whether to replace it." });
            }
            else
            {
                record = new AttendanceRecord { UserId = userId, ChildId = childId, Date = ToUtc(date) };
                context.AttendanceRecords.Add(record);
            }

            record.WasPresent = row.WasPresent;
            record.DropOffTime = row.WasPresent ? row.DropOff?.ToTimeSpan() : null;
            record.PickUpTime = row.WasPresent ? row.PickUp?.ToTimeSpan() : null;
        }

        run.Status = "Saved";
        run.SavedCount = days.Count;
        run.CorrectedCount = Math.Min(dto.CorrectedCount, days.Count);
        await context.SaveChangesAsync();
        await transaction.CommitAsync();

        return Ok(new { saved = days.Count, childrenAdded = newChildren.Count });
    }

    /// <summary>Needs an API key. If Vision:AllowedEmails is set, only those accounts can scan.</summary>
    private bool IsAvailable()
    {
        if (!reader.IsConfigured) return false;

        var allowed = configuration["Vision:AllowedEmails"];
        if (string.IsNullOrWhiteSpace(allowed)) return true;

        var email = User.FindFirstValue(ClaimTypes.Email);
        return allowed.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)
            .Contains(email, StringComparer.OrdinalIgnoreCase);
    }

    private async Task Finish(ScanRun run, string status, Stopwatch timer)
    {
        run.Status = status;
        run.DurationMs = (int)timer.ElapsedMilliseconds;
        await context.SaveChangesAsync();
    }

    private static string? DetectType(byte[] bytes) => bytes switch
    {
        [0xFF, 0xD8, 0xFF, ..] => "image/jpeg",
        [0x89, 0x50, 0x4E, 0x47, ..] => "image/png",
        [0x52, 0x49, 0x46, 0x46, _, _, _, _, 0x57, 0x45, 0x42, 0x50, ..] => "image/webp",
        _ => null
    };

    private static DateTime StartOf(int year, int month) => new(year, month, 1, 0, 0, 0, DateTimeKind.Utc);
    private static DateTime ToUtc(DateOnly date) => date.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
    private int GetUserId() => int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
}
