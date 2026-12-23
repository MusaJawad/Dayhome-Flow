using System.Globalization;
using DayhomeFlowApi.Dtos;
using DayhomeFlowApi.Models;

namespace DayhomeFlowApi.Scanning;

public static class ScanIssues
{
    public const string UnknownChild = "unknown-child";
    public const string CheckName = "check-name";
    public const string FutureDate = "future-date";
    public const string MissingTime = "missing-time";
    public const string TimeOrder = "time-order";
    public const string OddHours = "odd-hours";
    public const string HoursOnly = "hours-only";
    public const string Unclear = "unclear";
    public const string Duplicate = "duplicate";
    public const string AlreadyRecorded = "already-recorded";
}

/// <summary>
/// Checks what the model read against plain rules. Anything doubtful is flagged for the
/// educator. Nothing is corrected silently and nothing is saved here.
/// </summary>
public static class ScanPipeline
{
    public static List<ScanRowDto> Check(
        IReadOnlyList<ScannedEntryDto> entries,
        DateOnly today,
        IReadOnlyList<Child> children,
        IReadOnlyDictionary<(int ChildId, DateOnly Date), AttendanceRecord> existing)
    {
        var rows = entries.Select(entry => CheckEntry(entry, today, children, existing)).ToList();

        var repeats = rows
            .GroupBy(row => (Who: row.ChildId?.ToString() ?? row.Name.ToLowerInvariant(), row.Date))
            .Where(group => group.Count() > 1);

        foreach (var row in repeats.SelectMany(group => group)) row.Issues.Add(ScanIssues.Duplicate);

        return rows;
    }

    private static ScanRowDto CheckEntry(
        ScannedEntryDto entry, DateOnly today, IReadOnlyList<Child> children,
        IReadOnlyDictionary<(int, DateOnly), AttendanceRecord> existing)
    {
        var match = NameMatcher.Find(entry.Name, children);
        var row = new ScanRowDto
        {
            Name = entry.Name.Trim(),
            ChildId = match.Child?.Id,
            Date = entry.Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            WasPresent = !entry.Absent
        };

        if (match.Child == null) row.Issues.Add(ScanIssues.UnknownChild);
        else if (!match.IsCertain || entry.NameUnsure) row.Issues.Add(ScanIssues.CheckName);

        if (entry.Date > today) row.Issues.Add(ScanIssues.FutureDate);
        if (row.WasPresent) CheckTimes(entry, row);
        if (entry.Unclear) row.Issues.Add(ScanIssues.Unclear);

        if (match.Child != null && existing.TryGetValue((match.Child.Id, entry.Date), out var record))
        {
            row.Issues.Add(ScanIssues.AlreadyRecorded);
            row.Existing = new ExistingDayDto
            {
                WasPresent = record.WasPresent,
                DropOff = record.DropOffTime?.ToString(@"hh\:mm", CultureInfo.InvariantCulture),
                PickUp = record.PickUpTime?.ToString(@"hh\:mm", CultureInfo.InvariantCulture)
            };
        }

        return row;
    }

    private static void CheckTimes(ScannedEntryDto entry, ScanRowDto row)
    {
        row.DropOff = entry.DropOff?.ToString("HH:mm", CultureInfo.InvariantCulture);
        row.PickUp = entry.PickUp?.ToString("HH:mm", CultureInfo.InvariantCulture);

        if (entry.DropOff == null && entry.PickUp == null && entry.TotalHours > 0)
        {
            row.HoursOnly = entry.TotalHours;
            row.Issues.Add(ScanIssues.HoursOnly);
        }
        else if (entry.DropOff is not { } dropOff || entry.PickUp is not { } pickUp)
        {
            row.Issues.Add(ScanIssues.MissingTime);
        }
        else if (pickUp <= dropOff)
        {
            row.Issues.Add(ScanIssues.TimeOrder);
        }
        else if ((pickUp - dropOff).TotalHours is < 0.75 or > 13)
        {
            // Real days run from under an hour to about 13. Outside that, a digit is probably wrong.
            row.Issues.Add(ScanIssues.OddHours);
        }
    }
}
