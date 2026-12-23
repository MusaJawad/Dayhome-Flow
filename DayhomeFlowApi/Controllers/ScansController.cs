using System.Security.Claims;
using DayhomeFlowApi.Data;
using DayhomeFlowApi.Dtos;
using DayhomeFlowApi.Models;
using DayhomeFlowApi.Scanning;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DayhomeFlowApi.Controllers;

/// <summary>
/// Checks what the model on the educator's device read, then saves only what they approve.
/// Photos never reach the server.
/// </summary>
[ApiController]
[Route("api/[controller]")]
[Authorize]
public class ScansController(DayhomeFlowContext context) : ControllerBase
{
    private const int MaxScansPerDay = 100;

    /// <summary>Lets the website show scanning only when this version of the server is running.</summary>
    [HttpGet("status")]
    public ActionResult Status() => Ok(new { available = true });

    [HttpPost]
    public async Task<ActionResult<ScanResultDto>> Check(ScannedSheetDto sheet)
    {
        var userId = GetUserId();
        var since = DateTime.UtcNow.AddDays(-1);
        if (await context.ScanRuns.CountAsync(s => s.UserId == userId && s.CreatedAt > since) >= MaxScansPerDay)
        {
            return StatusCode(StatusCodes.Status429TooManyRequests,
                new { message = "That's the limit for sheets today. Try again tomorrow." });
        }
        if (sheet.Entries.Any(entry => entry.Date.Year is < 2000 or > 2100)) return BadRequest(new { message = "Check the date." });

        // "Today" comes from the educator's device. Allow a day either way for time zones.
        var utcToday = DateOnly.FromDateTime(DateTime.UtcNow);
        var today = Math.Abs(sheet.Today.DayNumber - utcToday.DayNumber) > 1 ? utcToday : sheet.Today;

        var children = await context.Children.Where(c => c.UserId == userId && c.IsActive).ToListAsync();
        var first = ToUtc(sheet.Entries.Min(entry => entry.Date));
        var last = ToUtc(sheet.Entries.Max(entry => entry.Date));
        var existing = await LoadDays(userId, first, last);

        var rows = ScanPipeline.Check(sheet.Entries, today, children, existing);
        var run = new ScanRun
        {
            UserId = userId,
            CreatedAt = DateTime.UtcNow,
            Model = sheet.Model,
            DurationMs = sheet.DurationMs,
            EntryCount = rows.Count,
            FlaggedCount = rows.Count(row => row.Issues.Count > 0)
        };
        context.ScanRuns.Add(run);
        await context.SaveChangesAsync();

        return Ok(new ScanResultDto { ScanId = run.Id, Rows = rows });
    }

    [HttpPost("save")]
    public async Task<ActionResult> Save(SaveScanDto dto)
    {
        var userId = GetUserId();
        var run = await context.ScanRuns.FirstOrDefaultAsync(s => s.Id == dto.ScanId && s.UserId == userId);
        if (run == null) return NotFound(new { message = "Scan not found. Scan the sheet again." });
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
        var existing = await LoadDays(userId, first, last);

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

    private async Task<Dictionary<(int, DateOnly), AttendanceRecord>> LoadDays(int userId, DateTime first, DateTime last) =>
        (await context.AttendanceRecords.Where(a => a.UserId == userId && a.Date >= first && a.Date <= last).ToListAsync())
        .GroupBy(a => (a.ChildId, DateOnly.FromDateTime(a.Date)))
        .ToDictionary(g => g.Key, g => g.First());

    private static DateTime ToUtc(DateOnly date) => date.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
    private int GetUserId() => int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
}
