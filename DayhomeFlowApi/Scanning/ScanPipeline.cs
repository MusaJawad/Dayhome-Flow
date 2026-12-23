using System.Globalization;
using DayhomeFlowApi.Dtos;
using DayhomeFlowApi.Models;

namespace DayhomeFlowApi.Scanning;

public static class ScanIssues
{
    public const string UnknownChild = "unknown-child";
    public const string CheckName = "check-name";
    public const string BadDate = "bad-date";
    public const string OtherMonth = "other-month";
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
/// Step 3 of the pipeline: checks what was read against plain rules. Anything doubtful is
/// flagged for the educator. Nothing is corrected silently and nothing is saved here.
/// </summary>
public static class ScanPipeline
{
    private const int MaxRows = 500;

    public static List<ScanRowDto> Check(
        SheetReading reading,
        int year,
        int month,
        DateOnly today,
        IReadOnlyList<Child> children,
        IReadOnlyDictionary<(int ChildId, DateOnly Date), AttendanceRecord> existing)
    {
        var rows = reading.Entries.Take(MaxRows).Select(entry => CheckEntry(entry, year, month, today, children, existing)).ToList();

        var repeats = rows
            .Where(row => row.Date != null)
            .GroupBy(row => (Who: row.ChildId?.ToString() ?? row.Name.ToLowerInvariant(), row.Date))
            .Where(group => group.Count() > 1);

        foreach (var row in repeats.SelectMany(group => group)) row.Issues.Add(ScanIssues.Duplicate);

        return rows;
    }

    private static ScanRowDto CheckEntry(
        SheetEntry entry, int year, int month, DateOnly today,
        IReadOnlyList<Child> children,
        IReadOnlyDictionary<(int, DateOnly), AttendanceRecord> existing)
    {
        var match = NameMatcher.Find(entry.Name, children);
        var row = new ScanRowDto
        {
            Name = entry.Name.Trim() is { Length: > 100 } name ? name[..100] : entry.Name.Trim(),
            ChildId = match.Child?.Id,
            WasPresent = !entry.Absent
        };

        if (match.Child == null) row.Issues.Add(ScanIssues.UnknownChild);
        else if (!match.IsCertain) row.Issues.Add(ScanIssues.CheckName);

        if (DateOnly.TryParseExact(entry.Date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date))
        {
            row.Date = entry.Date;
            if (date > today) row.Issues.Add(ScanIssues.FutureDate);
            else if (date.Year != year || date.Month != month) row.Issues.Add(ScanIssues.OtherMonth);
        }
        else
        {
            row.Issues.Add(ScanIssues.BadDate);
        }

        if (row.WasPresent) CheckTimes(entry, row);
        if (entry.Unclear.Count > 0) row.Issues.Add(ScanIssues.Unclear);

        if (match.Child != null && row.Date != null && existing.TryGetValue((match.Child.Id, date), out var record))
        {
            row.Issues.Add(ScanIssues.AlreadyRecorded);
            row.Existing = new ExistingDayDto
            {
                WasPresent = record.WasPresent,
                DropOff = Format(record.DropOffTime),
                PickUp = Format(record.PickUpTime)
            };
        }

        return row;
    }

    private static void CheckTimes(SheetEntry entry, ScanRowDto row)
    {
        var dropOff = ParseTime(entry.DropOff);
        var pickUp = ParseTime(entry.PickUp);
        row.DropOff = dropOff?.ToString("HH:mm", CultureInfo.InvariantCulture);
        row.PickUp = pickUp?.ToString("HH:mm", CultureInfo.InvariantCulture);

        if (dropOff == null && pickUp == null &&
            decimal.TryParse(entry.TotalHours, NumberStyles.Number, CultureInfo.InvariantCulture, out var total) &&
            total is > 0 and <= 24)
        {
            row.HoursOnly = total;
            row.Issues.Add(ScanIssues.HoursOnly);
            return;
        }

        if (dropOff == null || pickUp == null)
        {
            row.Issues.Add(ScanIssues.MissingTime);
            return;
        }

        if (pickUp <= dropOff)
        {
            row.Issues.Add(ScanIssues.TimeOrder);
            return;
        }

        // Real days run from under an hour to about 13. Outside that, a digit is probably wrong.
        var hours = (pickUp.Value - dropOff.Value).TotalHours;
        if (hours is < 0.75 or > 13 || dropOff.Value.Hour < 5) row.Issues.Add(ScanIssues.OddHours);
    }

    private static TimeOnly? ParseTime(string text) =>
        TimeOnly.TryParseExact(text, ["HH:mm", "H:mm"], CultureInfo.InvariantCulture, DateTimeStyles.None, out var time)
            ? time
            : null;

    private static string? Format(TimeSpan? time) => time?.ToString(@"hh\:mm", CultureInfo.InvariantCulture);
}
